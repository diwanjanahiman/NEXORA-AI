---
name: OpenAI provider setup
description: Fallback when managed OpenAI provisioning is unavailable in this workspace.
---

The documented managed OpenAI provisioning callback was not available in this workspace runtime, and connector search found no OpenAI integration. After the documented setup retries, the supported fallback is a direct OpenAI-compatible provider configured through the secure secrets flow.

**Why:** The application still needs a real server-side provider, but the managed provisioning path cannot be used when its callback is not registered.

**How to apply:** Check the current integration/setup instructions first. If managed provisioning is unavailable, request the provider credential through Replit Secrets, keep it server-only, and verify with a real request without printing the credential.
