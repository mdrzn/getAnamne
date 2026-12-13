import { createRequire } from "module";
import assert from "assert";
const require = createRequire(import.meta.url);
const { classify, PLATFORMS, liveReplyDone, liveConversationUrl, keepHeaders } = require("../platforms.js");
const { claudeChatId, claudeOrgFromCookie, claudeConversationUrl } = require("../claude-rest.js");

let pass = 0;
const ok = (name, fn) => {
  try { fn(); pass++; console.log("  ✓", name); }
  catch (e) { console.error("  ✗", name, "\n   ", e.message); process.exitCode = 1; }
};

const UUID = "11111111-2222-4333-8444-555555555555";

ok("ChatGPT conversation GET", () => {
  const r = classify(`https://chatgpt.com/backend-api/conversation/${UUID}`);
  assert.deepEqual(r, { platform: "chatgpt", kind: "conversation-json" });
});
ok("Claude conversation GET", () => {
  const r = classify(`https://claude.ai/api/organizations/${UUID}/chat_conversations/${UUID}?tree=True`);
  assert.deepEqual(r, { platform: "claude", kind: "conversation-json" });
});
ok("Gemini batchexecute (any rpcid — not keyed to an obfuscated id)", () => {
  assert.equal(classify("https://gemini.google.com/_/BardChatUi/data/batchexecute?rpcids=hNvQHb").platform, "gemini");
  assert.equal(classify("https://gemini.google.com/_/BardChatUi/data/batchexecute?rpcids=ZZZnew99").platform, "gemini");
});
ok("Perplexity thread by UUID; helper endpoints don't match", () => {
  assert.equal(classify(`https://www.perplexity.ai/rest/thread/${UUID}?with_schematized_response=true`).platform, "perplexity");
  assert.equal(classify("https://www.perplexity.ai/rest/thread/mark_viewed?version=2.18"), null);
  assert.equal(classify("https://www.perplexity.ai/rest/thread/list_pinned_ask_threads"), null);
});
ok("Grok load-responses matches; node/bare endpoints don't (avoid empty noise)", () => {
  assert.equal(classify(`https://grok.com/rest/app-chat/conversations/${UUID}/load-responses`).platform, "grok");
  assert.equal(classify(`https://grok.com/rest/app-chat/conversations/${UUID}/response-node`), null);
  assert.equal(classify(`https://grok.com/rest/app-chat/conversations/${UUID}`), null);
});
ok("DeepSeek history messages", () => {
  const r = classify(`https://chat.deepseek.com/api/v0/chat/history_messages?chat_session_id=${UUID}`);
  assert.equal(r && r.platform, "deepseek");
});
ok("unrelated URL → null", () => {
  assert.equal(classify("https://example.com/api/foo"), null);
  assert.equal(classify("https://chatgpt.com/backend-api/me"), null);
});
ok("ChatGPT Nov-2026 plural endpoint", () => {
  const id = "6a000000-0000-8000-8000-000000000001";
  assert.deepEqual(classify(`https://chatgpt.com/backend-api/conversations/${id}?num_turns=10&include_has_versions=true`), { platform: "chatgpt", kind: "conversation-json" });
  assert.equal(classify("https://chatgpt.com/backend-api/conversations?conversation_origin=tpp&limit=20&offset=0"), null);
  assert.equal(classify("https://chatgpt.com/backend-api/gizmos/g-p-0123456789abcdef0123456789abcdef/conversations?limit=5"), null);
  assert.equal(classify("https://chatgpt.com/backend-api/conversation/init"), null);
});

ok("Claude endpoint variants", () => {
  const id = "11111111-2222-4333-8444-555555555555";
  const C = { platform: "claude", kind: "conversation-json" };
  assert.deepEqual(classify(`https://claude.ai/api/organizations/${id}/chat_conversations/${id}?tree=True&rendering_mode=messages`), C);
  assert.deepEqual(classify(`https://claude.ai/api/organizations/${id}/chat_conversations_v2/${id}`), C);
  assert.deepEqual(classify(`https://claude.ai/api/organizations/${id}/conversations/${id}`), C);
  assert.deepEqual(classify(`https://claude.ai/api/chat_conversations/${id}`), C);
  assert.equal(classify(`https://claude.ai/api/organizations/${id}/chat_conversations/${id}/completion`)?.kind, undefined);
  assert.equal(classify(`https://claude.ai/api/organizations/${id}/chat_conversations/${id}/title`), null);
  assert.equal(classify(`https://claude.ai/api/organizations/${id}/chat_conversations?limit=30`), null);
});

ok("non-string → null", () => {
  assert.equal(classify(null), null);
  assert.equal(classify(123), null);
});

ok("every platform is registered", () => {
  assert.deepEqual(PLATFORMS.map((p) => p.id), ["chatgpt", "claude", "gemini", "perplexity", "grok", "deepseek"]);
});

ok("Claude side requests under a conversation are not conversations", () => {
  const id = "11111111-2222-4333-8444-555555555555";
  assert.equal(classify(`/api/organizations/${id}/chat_conversations/${id}/shares`), null);
  assert.equal(classify(`/api/organizations/${id}/chat_conversations/${id}/composer_notices`), null);
  assert.deepEqual(classify(`/api/organizations/${id}/chat_conversations/${id}/`), { platform: "claude", kind: "conversation-json" });
});

ok("Claude active fetch: conversation id from the page path", () => {
  const id = "5f5f5f5f-6a6a-4b7b-8c8c-9d9d9d9d9d9d";
  assert.equal(claudeChatId(`/chat/${id}`), id);
  assert.equal(claudeChatId(`/chat/${id}/`), id);
  assert.equal(claudeChatId("/new"), null);
  assert.equal(claudeChatId("/project/01900000-aaaa-7bbb-8ccc-dddddddddddd"), null);
  assert.equal(claudeChatId("/chat/not-a-uuid"), null);
});

ok("Claude active fetch: organization from the lastActiveOrg cookie", () => {
  assert.equal(claudeOrgFromCookie("a=1; lastActiveOrg=0a0a0a0a-1b1b-4c2c-8d3d-4e4e4e4e4e4e; b=2"), "0a0a0a0a-1b1b-4c2c-8d3d-4e4e4e4e4e4e");
  assert.equal(claudeOrgFromCookie("a=1; b=2"), null);
  assert.equal(claudeOrgFromCookie("lastActiveOrg=../evil"), null);
});

ok("Claude active fetch: REST URL matches the capture rule", () => {
  const u = claudeConversationUrl("aaaaaaaa-2222-4333-8444-555555555555", "bbbbbbbb-2222-4333-8444-555555555555");
  assert.equal(u, "/api/organizations/aaaaaaaa-2222-4333-8444-555555555555/chat_conversations/bbbbbbbb-2222-4333-8444-555555555555?tree=True&rendering_mode=messages&render_all_tools=true");
  assert.deepEqual(classify(u), { platform: "claude", kind: "conversation-json" });
});

// Saving while the tab is open: after a reply streams, inject.js asks for the whole
// conversation again. These decide when, and which URL.
const B = "5f5f5f5f-6a6a-4b7b-8c8c-9d9d9d9d9d9d";
ok("live: reply requests are recognized per site", () => {
  assert.equal(liveReplyDone("chatgpt", "https://chatgpt.com/backend-api/f/conversation"), true);
  assert.equal(liveReplyDone("chatgpt", "https://chatgpt.com/backend-api/conversation"), true);
  assert.equal(liveReplyDone("chatgpt", `https://chatgpt.com/backend-api/conversation/${UUID}`), false);
  assert.equal(liveReplyDone("deepseek", "https://chat.deepseek.com/api/v0/chat/completion"), true);
  assert.equal(liveReplyDone("deepseek", "https://chat.deepseek.com/api/v0/chat/regenerate"), true);
  assert.equal(liveReplyDone("deepseek", "https://chat.deepseek.com/api/v0/chat/history_messages?chat_session_id=x"), false);
  assert.equal(liveReplyDone("grok", "https://grok.com/rest/app-chat/conversations/new"), true);
  assert.equal(liveReplyDone("grok", `https://grok.com/rest/app-chat/conversations/${UUID}/responses`), true);
  assert.equal(liveReplyDone("grok", `https://grok.com/rest/app-chat/conversations/${UUID}/load-responses`), false);
  assert.equal(liveReplyDone("perplexity", "https://www.perplexity.ai/rest/sse/perplexity_ask"), true);
  assert.equal(liveReplyDone("claude", "https://claude.ai/anything"), false);
  assert.equal(liveReplyDone("claude", "https://claude.ai/anthropic.bard.api.v1alpha.ConversationService/SendMessage?via=rest"), true);
  assert.equal(liveReplyDone("claude", `https://claude.ai/api/organizations/${UUID}/chat_conversations/${UUID}/completion`), true);
  assert.equal(liveReplyDone("claude", `https://claude.ai/api/organizations/${UUID}/chat_conversations/${UUID}/retry_completion`), true);
});

ok("live: a new chat gets its URL from the address bar", () => {
  const u = liveConversationUrl("deepseek", `/a/chat/s/${UUID}`, null);
  assert.equal(u, `/api/v0/chat/history_messages?chat_session_id=${UUID}`);
  assert.deepEqual(classify("https://chat.deepseek.com" + u), { platform: "deepseek", kind: "conversation-json" });
  for (const [p, path] of [["chatgpt", `/c/${UUID}`], ["chatgpt", `/g/g-p-0123456789abcdef/c/${UUID}`], ["grok", `/c/${UUID}`]]) {
    const v = liveConversationUrl(p, path, null);
    assert.ok(v && v.includes(UUID), p);
    assert.equal(classify("https://x" + v).platform, p);
  }
  assert.equal(liveConversationUrl("chatgpt", "/", null), null);
  // ChatGPT: the paged request the page itself makes, so a reply costs the last turns only.
  assert.equal(liveConversationUrl("chatgpt", `/c/${UUID}`, null), `/backend-api/conversations/${UUID}?num_turns=10&include_has_versions=true`);
  // Claude's request is made by bridge.js, which knows the organization.
  assert.equal(liveConversationUrl("claude", `/chat/${UUID}`, { url: "/x", path: `/chat/${UUID}` }), null);
});

ok("live: the page's own request shape is reused, with the open chat's id", () => {
  const last = { url: `/backend-api/conversations/${UUID}?num_turns=10&include_has_versions=true`, path: `/c/${UUID}` };
  assert.equal(liveConversationUrl("chatgpt", `/c/${B}`, last), `/backend-api/conversations/${B}?num_turns=10&include_has_versions=true`);
  assert.equal(liveConversationUrl("chatgpt", `/c/${UUID}`, last), last.url);
  // DeepSeek's own request carries cache parameters that go stale: always the plain URL.
  const dl = { url: `/api/v0/chat/history_messages?chat_session_id=${UUID}&cache_version=4&cache_reset_at=1796145206`, path: `/a/chat/s/${UUID}` };
  assert.equal(liveConversationUrl("deepseek", `/a/chat/s/${UUID}`, dl), `/api/v0/chat/history_messages?chat_session_id=${UUID}`);
  assert.equal(liveConversationUrl("deepseek", `/a/chat/s/${B}`, dl), `/api/v0/chat/history_messages?chat_session_id=${B}`);
  // Perplexity's address bar has a slug, so only a thread the page loaded on this page is refetched.
  const pl = { url: `/rest/thread/${UUID}?with_schematized_response=true`, path: "/search/fridge-abc" };
  assert.equal(liveConversationUrl("perplexity", "/search/fridge-abc", pl), pl.url);
  assert.equal(liveConversationUrl("perplexity", "/search/other-xyz", pl), null);
});

ok("live: login headers are kept, one-off and body headers are not", () => {
  assert.deepEqual(keepHeaders({ Authorization: "Bearer t", "Content-Type": "application/json", "x-app-version": "2", "x-ds-pow-response": "p", "X-Request-Id": "r", "content-length": "5" }),
    { authorization: "Bearer t", "x-app-version": "2" });
});

console.log(`\n${pass} checks passed.`);
