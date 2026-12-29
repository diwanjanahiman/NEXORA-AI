import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const usersByToken = new Map([
  ["user-a-token", { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", email: "a@example.com" }],
  ["user-b-token", { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", email: "b@example.com" }],
]);
const records = [];
const requests = [];
const userAId = usersByToken.get("user-a-token").id;
const userBId = usersByToken.get("user-b-token").id;

let mockServer;
let apiServer;
let apiBaseUrl;

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve(server.address().port);
    });
  });
}

function close(server) {
  return new Promise((resolve, reject) => {
    if (!server) {
      resolve();
      return;
    }
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

async function readBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  if (chunks.length === 0) return undefined;
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function sendJson(response, statusCode, body) {
  response.writeHead(statusCode, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

function sessionFor(user, token) {
  return {
    access_token: token,
    refresh_token: `${token}-refresh`,
    expires_in: 3600,
    token_type: "bearer",
    user,
  };
}

function createMockSupabaseServer() {
  return createServer(async (request, response) => {
    try {
      const url = new URL(request.url, "http://127.0.0.1");
      const token = (request.headers.authorization ?? "").replace(
        /^Bearer\s+/i,
        "",
      );
      const currentUser = usersByToken.get(token);
      const requestBody = await readBody(request);

      requests.push({
        method: request.method,
        pathname: url.pathname,
        userIdFilter: url.searchParams.get("user_id"),
        projectIdFilter: url.searchParams.get("id"),
        token,
      });

      if (request.headers.apikey !== "test-public-anon-key") {
        sendJson(response, 401, { message: "invalid api key" });
        return;
      }

      if (url.pathname === "/auth/v1/user" && request.method === "GET") {
        if (!currentUser) {
          sendJson(response, 401, { message: "invalid token" });
          return;
        }
        sendJson(response, 200, currentUser);
        return;
      }

      if (url.pathname === "/auth/v1/signup" && request.method === "POST") {
        sendJson(response, 200, {
          user: { ...usersByToken.get("user-a-token"), email: requestBody.email },
          session: sessionFor(
            { ...usersByToken.get("user-a-token"), email: requestBody.email },
            "user-a-token",
          ),
        });
        return;
      }

      if (
        url.pathname === "/auth/v1/token" &&
        request.method === "POST" &&
        url.searchParams.get("grant_type") === "password"
      ) {
        sendJson(
          response,
          200,
          sessionFor(usersByToken.get("user-b-token"), "user-b-token"),
        );
        return;
      }

      if (
        url.pathname === "/auth/v1/token" &&
        request.method === "POST" &&
        url.searchParams.get("grant_type") === "refresh_token"
      ) {
        sendJson(
          response,
          200,
          sessionFor(usersByToken.get("user-a-token"), "user-a-token"),
        );
        return;
      }

      if (url.pathname === "/auth/v1/logout" && request.method === "POST") {
        if (!currentUser) {
          sendJson(response, 401, { message: "invalid token" });
          return;
        }
        response.writeHead(204);
        response.end();
        return;
      }

      if (url.pathname !== "/rest/v1/projects" || !currentUser) {
        sendJson(response, 404, { message: "not found" });
        return;
      }

      const userFilter = url.searchParams.get("user_id");
      const projectIdFilter = url.searchParams.get("id");

      if (request.method === "POST") {
        if (requestBody.user_id !== currentUser.id) {
          sendJson(response, 403, { message: "RLS denied insert" });
          return;
        }

        const now = new Date().toISOString();
        const project = {
          id: "11111111-1111-4111-8111-111111111111",
          ...requestBody,
          created_at: now,
          updated_at: now,
        };
        records.push(project);
        sendJson(response, 201, [project]);
        return;
      }

      // Emulate RLS: even if a caller omits the owner filter, rows belonging
      // to another signed-in user are never returned or changed.
      const matchingRecords = records.filter(
        (record) =>
          record.user_id === currentUser.id &&
          (!userFilter || userFilter === `eq.${currentUser.id}`) &&
          (!projectIdFilter || projectIdFilter === `eq.${record.id}`),
      );

      if (request.method === "GET") {
        sendJson(response, 200, matchingRecords);
        return;
      }

      if (request.method === "PATCH") {
        for (const record of matchingRecords) {
          Object.assign(record, requestBody, { updated_at: new Date().toISOString() });
        }
        sendJson(response, 200, matchingRecords);
        return;
      }

      if (request.method === "DELETE") {
        for (const record of matchingRecords) {
          records.splice(records.indexOf(record), 1);
        }
        sendJson(response, 200, matchingRecords);
        return;
      }

      sendJson(response, 405, { message: "method not allowed" });
    } catch {
      sendJson(response, 500, { message: "mock server error" });
    }
  });
}

before(async () => {
  mockServer = createMockSupabaseServer();
  const mockPort = await listen(mockServer);

  process.env.NODE_ENV = "test";
  process.env.SUPABASE_URL = `http://127.0.0.1:${mockPort}/extra/copied/path`;
  process.env.SUPABASE_ANON_KEY = "test-public-anon-key";
  process.env.CORS_ORIGINS = "http://localhost:5173";

  const { default: app } = await import("../dist/app.mjs");
  apiServer = app.listen(0, "127.0.0.1");
  const apiPort = await new Promise((resolve) =>
    apiServer.once("listening", () => resolve(apiServer.address().port)),
  );
  apiBaseUrl = `http://127.0.0.1:${apiPort}/api`;
});

after(async () => {
  await close(apiServer);
  await close(mockServer);
});

test("auth routes work and users cannot access another user's projects", async () => {
  const signUpResponse = await fetch(`${apiBaseUrl}/v1/auth/signup`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: "a@example.com",
      password: "long-enough-password",
    }),
  });
  assert.equal(signUpResponse.status, 201);
  const signedUp = await signUpResponse.json();
  assert.equal(signedUp.user.id, userAId);
  assert.equal(signedUp.session.access_token, "user-a-token");

  const signInResponse = await fetch(`${apiBaseUrl}/v1/auth/signin`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: "b@example.com",
      password: "example-password",
    }),
  });
  assert.equal(signInResponse.status, 200);
  const signedIn = await signInResponse.json();
  assert.equal(signedIn.user.id, userBId);
  assert.equal(signedIn.session.access_token, "user-b-token");

  const createResponse = await fetch(`${apiBaseUrl}/v1/projects`, {
    method: "POST",
    headers: {
      authorization: "Bearer user-a-token",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      name: "A private project",
      data: { pages: ["home"] },
    }),
  });
  assert.equal(createResponse.status, 201);
  const created = (await createResponse.json()).project;
  assert.equal(created.user_id, userAId);

  const listResponse = await fetch(`${apiBaseUrl}/v1/projects`, {
    headers: { authorization: "Bearer user-b-token" },
  });
  assert.equal(listResponse.status, 200);
  assert.deepEqual((await listResponse.json()).projects, []);

  const getOtherResponse = await fetch(
    `${apiBaseUrl}/v1/projects/${created.id}`,
    { headers: { authorization: "Bearer user-b-token" } },
  );
  assert.equal(getOtherResponse.status, 404);

  const updateOtherResponse = await fetch(
    `${apiBaseUrl}/v1/projects/${created.id}`,
    {
      method: "PATCH",
      headers: {
        authorization: "Bearer user-b-token",
        "content-type": "application/json",
      },
      body: JSON.stringify({ name: "Changed by B" }),
    },
  );
  assert.equal(updateOtherResponse.status, 404);

  const deleteOtherResponse = await fetch(
    `${apiBaseUrl}/v1/projects/${created.id}`,
    {
      method: "DELETE",
      headers: { authorization: "Bearer user-b-token" },
    },
  );
  assert.equal(deleteOtherResponse.status, 404);

  const ownListResponse = await fetch(`${apiBaseUrl}/v1/projects`, {
    headers: { authorization: "Bearer user-a-token" },
  });
  assert.equal(ownListResponse.status, 200);
  assert.equal(
    (await ownListResponse.json()).projects[0].id,
    created.id,
  );

  const getOwnResponse = await fetch(
    `${apiBaseUrl}/v1/projects/${created.id}`,
    { headers: { authorization: "Bearer user-a-token" } },
  );
  assert.equal(getOwnResponse.status, 200);
  assert.equal((await getOwnResponse.json()).project.name, "A private project");

  const updateOwnResponse = await fetch(
    `${apiBaseUrl}/v1/projects/${created.id}`,
    {
      method: "PATCH",
      headers: {
        authorization: "Bearer user-a-token",
        "content-type": "application/json",
      },
      body: JSON.stringify({ name: "A renamed project" }),
    },
  );
  assert.equal(updateOwnResponse.status, 200);
  assert.equal(
    (await updateOwnResponse.json()).project.name,
    "A renamed project",
  );

  const deleteOwnResponse = await fetch(
    `${apiBaseUrl}/v1/projects/${created.id}`,
    {
      method: "DELETE",
      headers: { authorization: "Bearer user-a-token" },
    },
  );
  assert.equal(deleteOwnResponse.status, 204);

  const userBProjectRequests = requests.filter(
    (request) =>
      request.pathname === "/rest/v1/projects" &&
      request.token === "user-b-token",
  );
  assert.ok(userBProjectRequests.length >= 4);
  assert.ok(
    userBProjectRequests.every(
      (request) => request.userIdFilter === `eq.${userBId}`,
    ),
    "every project query for user B includes B's owner filter",
  );

  const migration = await readFile(
    new URL(
      "../../../supabase/migrations/20261109000100_create_projects.sql",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(migration, /enable row level security/i);
  assert.match(migration, /force row level security/i);
  assert.equal((migration.match(/auth\.uid\(\)/g) ?? []).length, 5);

  const signOutResponse = await fetch(`${apiBaseUrl}/v1/auth/signout`, {
    method: "POST",
    headers: { authorization: "Bearer user-a-token" },
  });
  assert.equal(signOutResponse.status, 204);
  assert.ok(
    requests.some(
      (request) =>
        request.pathname === "/auth/v1/logout" &&
        request.token === "user-a-token",
    ),
  );
});
