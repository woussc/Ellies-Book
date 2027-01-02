import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  AI_CONNECTIONS,
  CONSENT_ON_DEVICE,
  CONSENT_REMOTE,
  FIXED_QUESTIONS,
  ONBOARDING_PAGES,
  ONBOARDING_PROFILES,
  SEED_KEYS,
  STARTER_NODE_KINDS,
  STARTER_NODE_LABELS,
  addCategories,
  applyFixedAnswer,
  assertCanSend,
  buildBookSeed,
  buildChatMessages,
  canSendMessage,
  changeProfile,
  consentFor,
  createOnboardingDraft,
  defaultCashSeedAccount,
  fixedQuestionQueue,
  parseChatReply,
  splitCategoryLine,
  toggleStarterNode,
  validateAccountRows,
} from "../app/book/onboarding-model.mjs";
import { ACCOUNT_TYPES, BOOK_CURRENCIES, STAGE_LABELS } from "../app/book/money-types.mjs";
import { validAccount } from "../app/book/accounts-model.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const read = (file) => readFileSync(path.join(ROOT, file), "utf8");
const flow = read("app/book/onboarding-flow.tsx");

test("onboarding has at most four pages, in the contract order", () => {
  assert.deepEqual([...ONBOARDING_PAGES], ["profile", "categories-accounts", "starter-nodes", "connect-ai"]);
  assert.ok(ONBOARDING_PAGES.length <= 4);
  assert.equal(new Set(ONBOARDING_PAGES).size, ONBOARDING_PAGES.length);
  // The flow renders one section per page id and nothing else.
  const rendered = [...flow.matchAll(/page === "([a-z-]+)"/g)].map((match) => match[1]);
  for (const id of new Set(rendered)) assert.ok(ONBOARDING_PAGES.includes(id), `unknown page ${id}`);
});

test("profile labels match the approved copy", () => {
  assert.deepEqual(ONBOARDING_PROFILES.map((item) => item.label), ["Just me, one income", "Couple or family"]);
  assert.deepEqual(ONBOARDING_PROFILES.map((item) => item.code), ["solo", "household"]);
});

test("skipping accounts creates exactly one default cash account", () => {
  for (const profile of ONBOARDING_PROFILES.map((item) => item.code)) {
    for (const bookCurrency of BOOK_CURRENCIES) {
      const draft = { ...createOnboardingDraft(), profile, bookCurrency, accounts: [] };
      const seed = buildBookSeed(draft);
      assert.equal(seed.accounts.length, 1);
      assert.equal(seed.accounts[0].type, "cash");
      assert.ok(ACCOUNT_TYPES.includes(seed.accounts[0].type));
      assert.equal(seed.accounts[0].balance, 0);
      assert.equal(seed.bookCurrency, bookCurrency);
      // L1 accepts the same account once it has an id and currency.
      assert.ok(validAccount({ id: "a1", currency: bookCurrency, ...seed.accounts[0] }));
    }
  }
  assert.deepEqual(defaultCashSeedAccount("household").type, "cash");
});

test("untouched account rows count as skipped, and typed rows are kept", () => {
  const blank = { name: "", type: "bank", balance: "", owner: "Me" };
  assert.equal(buildBookSeed({ ...createOnboardingDraft(), accounts: [blank] }).accounts[0].type, "cash");
  const typed = { name: "Everyday", type: "bank", balance: "1,250.505", owner: "Me" };
  const seed = buildBookSeed({ ...createOnboardingDraft(), accounts: [typed, { name: "Visa", type: "credit_card", balance: "80", owner: "Me" }] });
  assert.deepEqual(seed.accounts.map((a) => [a.name, a.type, a.balance]), [["Everyday", "bank", 1250.51], ["Visa", "credit_card", 80]]);
  assert.deepEqual(seed.accounts[0].owner, { kind: "name", name: "Me" });
});

test("bad account rows return plain-language errors and never a seed", () => {
  const rows = [
    { name: "", type: "bank", balance: "20", owner: "Me" },
    { name: "Card", type: "credit_card", balance: "-5", owner: "Me" },
    { name: "Cash", type: "cash", balance: "abc", owner: "Me" },
  ];
  const checked = validateAccountRows(rows, { bookCurrency: "USD" });
  assert.equal(checked.ok, false);
  assert.deepEqual(Object.keys(checked.errors).sort(), ["0", "1", "2"]);
  assert.throws(() => buildBookSeed({ ...createOnboardingDraft(), accounts: rows }));
});

test("JPY balances have no decimals", () => {
  const seed = buildBookSeed({ ...createOnboardingDraft(), bookCurrency: "JPY", accounts: [{ name: "Wallet", type: "cash", balance: "1200.6", owner: "Me" }] });
  assert.equal(seed.accounts[0].balance, 1201);
});

test("the book currency defaults to USD, follows en-SG, and is never rewritten", () => {
  assert.equal(createOnboardingDraft().bookCurrency, "USD");
  assert.equal(createOnboardingDraft({ locale: "en-SG" }).bookCurrency, "SGD");
  assert.equal(buildBookSeed({ ...createOnboardingDraft(), bookCurrency: "SGD" }).bookCurrency, "SGD");
  assert.equal(buildBookSeed({ ...createOnboardingDraft(), bookCurrency: "XXX" }).bookCurrency, "USD");
});

test("no message can be sent before the consent line is acknowledged", () => {
  for (const connection of AI_CONNECTIONS) {
    assert.equal(canSendMessage({ connection, consentAcknowledged: false }), false, connection);
    assert.equal(canSendMessage({ connection }), false, connection);
    assert.equal(canSendMessage({ connection, consentAcknowledged: "yes" }), false, connection);
    assert.equal(canSendMessage({ connection, consentAcknowledged: true }), connection !== "none", connection);
  }
  assert.equal(canSendMessage(), false);
  assert.throws(() => assertCanSend({ connection: "openrouter", consentAcknowledged: false }), /data note/);
  assert.doesNotThrow(() => assertCanSend({ connection: "apple-on-device", consentAcknowledged: true }));
});

test("consent strings: remote names what is sent and to whom, on-device says nothing leaves", () => {
  assert.match(CONSENT_REMOTE, /sends what you type/);
  assert.match(CONSENT_REMOTE, /OpenRouter/);
  assert.match(CONSENT_ON_DEVICE, /Nothing leaves your iPhone/);
  assert.equal(consentFor("apple-on-device"), CONSENT_ON_DEVICE);
  for (const connection of ["openrouter", "pasted-key", "none"]) assert.equal(consentFor(connection), CONSENT_REMOTE);
});

test("the screen shows the consent line before the chat, and the send handler checks it before any network call", () => {
  const connectPage = flow.slice(flow.indexOf("function ConnectAiPage"), flow.indexOf("function PasteKeyForm"));
  assert.ok(connectPage.indexOf("consentFor(connection)") > 0);
  assert.ok(connectPage.indexOf("consentFor(connection)") < connectPage.indexOf("<OnboardingChat"));
  const send = flow.slice(flow.indexOf("async function send("), flow.indexOf("const addable"));
  const guard = send.indexOf("canSendMessage(");
  assert.ok(guard > 0, "send() must call canSendMessage");
  for (const call of ["respondOnDevice(", "callAiService(", "readAiServiceSecret(", "fetch("]) {
    const at = send.indexOf(call);
    if (at >= 0) assert.ok(guard < at, `${call} runs before the consent check`);
  }
  assert.match(flow, /disabled=\{busy \|\| !sendAllowed/);
});

test("the seed holds no secret, token or key", () => {
  const draft = { ...createOnboardingDraft(), accounts: [{ name: "Everyday", type: "bank", balance: "10", owner: "Me" }] };
  const seed = buildBookSeed(draft, { connection: "pasted-key", consentAcknowledged: true });
  assert.deepEqual(Object.keys(seed).sort(), [...SEED_KEYS].sort());
  assert.deepEqual(Object.keys(seed.ai).sort(), ["connection", "consentAcknowledged"]);
  assert.match(JSON.stringify(seed), /"connection":"pasted-key"/);
  assert.doesNotMatch(JSON.stringify(seed), /sk-[A-Za-z0-9]|api[_-]?key|secret|bearer|access[_-]?token|verifier/i);
  // Extra fields on the draft never leak into the seed.
  const leaky = buildBookSeed({ ...draft, apiKey: "sk-live-123", token: "t" }, { connection: "openrouter", consentAcknowledged: true, apiKey: "sk-live-123" });
  assert.doesNotMatch(JSON.stringify(leaky), /sk-live-123/);
  // No AI means no consent claim.
  assert.deepEqual(buildBookSeed(draft, { connection: "none", consentAcknowledged: true }).ai, { connection: "none", consentAcknowledged: false });
});

test("keys are saved only through ai-provider-profiles, and the resume note holds no key", () => {
  assert.match(flow, /connectAiService\(/);
  for (const forbidden of ["saveNativeSecret", "aiProviderWebKey", "localStorage.setItem", "storeAiProviderKey"]) {
    assert.ok(!flow.includes(forbidden), `${forbidden} must not appear in the flow`);
  }
  assert.match(flow, /JSON\.stringify\(\{ draft, consent \}\)/);
  assert.ok(!flow.includes("console."), "no logging in the flow");
});

test("OpenRouter uses L2's PKCE API and stays off where it cannot return", () => {
  for (const name of ["buildOpenRouterOAuthUrl", "clearOAuthSession", "createPkcePair", "oauthRedirectUri", "writeOAuthSession"]) {
    assert.match(flow, new RegExp(`\\b${name}\\b`));
  }
  assert.match(flow, /from "\.\/ai-oauth-pkce\.mjs"/);
  assert.match(flow, /disabled=\{native\}/);
  // ai-oauth-pkce.mjs only accepts an http(s) callback, so a fenu:// return is not possible without an L2 change.
  assert.ok(!flow.includes("fenu://"));
});

test("the paste-a-key link sits after the other two options", () => {
  const page = flow.slice(flow.indexOf("function ConnectAiPage"), flow.indexOf("function PasteKeyForm"));
  const openRouter = page.indexOf("Continue with OpenRouter");
  const apple = page.indexOf("Apple on-device AI");
  const paste = page.indexOf("Paste a key instead");
  assert.ok(openRouter > 0 && openRouter < apple && apple < paste);
  assert.match(page, /\{onDevice && \(/);
});

test("consent block appears before the AI connect buttons", () => {
  const page = flow.slice(flow.indexOf("function ConnectAiPage"), flow.indexOf("function PasteKeyForm"));
  const consent = page.indexOf("onboarding-consent");
  const options = page.indexOf("onboarding-ai-options");
  assert.ok(consent > 0, "consent block exists");
  assert.ok(options > 0, "ai-options block exists");
  assert.ok(consent < options, "consent appears before ai-options");
});

test("no visible 'Committed' in any .tsx file or in onboarding copy", () => {
  // L5's own .tsx files. The repo-wide scan belongs to tests/money-types.test.mjs (L1).
  const files = ["first-run-setup.tsx", "budget-start-review.tsx", "onboarding-flow.tsx"].map((name) => path.join(ROOT, "app/book", name));
  for (const file of files) assert.ok(!/Committed/.test(readFileSync(file, "utf8")), `${path.relative(ROOT, file)} contains "Committed"`);
  assert.ok(!/Committed/.test(read("app/book/onboarding-model.mjs")));
  assert.equal(STARTER_NODE_LABELS.coming_up, STAGE_LABELS.committed);
  assert.equal(STARTER_NODE_LABELS.coming_up, "Still to pay");
});

test("onboarding CSS uses only --font-base and --font-hero and names no font or font file", () => {
  const css = read("app/book/onboarding-flow.css");
  assert.ok(!/@font-face/.test(css));
  assert.ok(!/\.(woff2?|ttf|otf)\b/i.test(css));
  const families = [...css.matchAll(/font-family:\s*([^;]+);/g)].map((match) => match[1].trim());
  assert.ok(families.length > 0);
  for (const family of families) assert.match(family, /^var\(--font-(base|hero), inherit\)$/, family);
  for (const shorthand of css.matchAll(/(?<![-\w])font:\s*([^;]+);/g)) assert.equal(shorthand[1].trim(), "inherit");
  for (const name of ["Manrope", "Plex", "TT Norms", "Montreux", "Helvetica", "Arial", "sans-serif", "system-ui"]) {
    assert.ok(!css.includes(name), `${name} must not appear`);
  }
});

test("the footer clears the safe area and the keyboard by 8px or more", () => {
  const css = read("app/book/onboarding-flow.css");
  assert.match(css, /padding:\s*12px var\(--ob-edge\) calc\(env\(safe-area-inset-bottom, 0px\) \+ 8px\)/);
  assert.match(css, /bottom:\s*var\(--ob-keyboard, 0px\)/);
  assert.match(flow, /visualViewport/);
});

test("starter nodes are the five first node kinds and each one toggles", () => {
  assert.equal(STARTER_NODE_KINDS.length, 5);
  const all = createOnboardingDraft().starterNodes;
  assert.deepEqual(all, [...STARTER_NODE_KINDS]);
  const without = toggleStarterNode(all, "coming_up");
  assert.ok(!without.includes("coming_up"));
  assert.deepEqual(toggleStarterNode(without, "coming_up"), all);
  assert.deepEqual(toggleStarterNode(all, "not_a_node"), all);
  assert.deepEqual(buildBookSeed({ ...createOnboardingDraft(), starterNodes: without }).starterNodes, without);
});

test("starter node kinds exist in L3's node model once it has landed", async (t) => {
  const file = path.join(ROOT, "app/book/node-model.mjs");
  if (!existsSync(file)) { t.skip("node-model.mjs (L3) is not merged yet"); return; }
  const model = await import(file);
  const sizes = model.NODE_SIZES ?? model.NODE_KINDS;
  const kinds = Array.isArray(sizes) ? sizes : Object.keys(sizes);
  for (const kind of STARTER_NODE_KINDS) assert.ok(kinds.includes(kind), `${kind} is not a NodeKind`);
});

test("switching profile swaps suggested categories only until the person edits them", () => {
  const base = createOnboardingDraft();
  const household = changeProfile(base, "household");
  assert.equal(household.profile, "household");
  assert.notDeepEqual(household.priorityCategories, base.priorityCategories);
  const edited = changeProfile({ ...base, priorityCategories: addCategories(base.priorityCategories, "Pets") }, "household");
  assert.ok(edited.priorityCategories.includes("Pets"));
  assert.equal(changeProfile(base, "nonsense"), base);
});

test("fixed questions: at most five, answers fill existing seed fields only", () => {
  assert.ok(FIXED_QUESTIONS.length > 0 && FIXED_QUESTIONS.length <= 5);
  let draft = createOnboardingDraft();
  const queue = fixedQuestionQueue(draft);
  assert.equal(queue.length, FIXED_QUESTIONS.length);
  const answers = { "spend-most": "Pets, Travel", "main-account": "Everyday", "main-balance": "250.5", "bills-due": "Not right now" };
  for (const question of queue) {
    const result = applyFixedAnswer(draft, question.id, answers[question.id]);
    assert.ok(result.ok, question.id);
    draft = result.draft;
  }
  const seed = buildBookSeed(draft);
  assert.deepEqual(Object.keys(seed).sort(), [...SEED_KEYS].sort());
  assert.ok(seed.priorityCategories.includes("Pets") && seed.priorityCategories.includes("Travel"));
  assert.deepEqual([seed.accounts.length, seed.accounts[0].name, seed.accounts[0].balance], [1, "Everyday", 250.5]);
  assert.ok(!seed.starterNodes.includes("coming_up"));
  assert.equal(applyFixedAnswer(draft, "main-balance", "lots").ok, false);
  assert.equal(applyFixedAnswer(draft, "spend-most", "  ").ok, false);
  assert.equal(applyFixedAnswer(draft, "unknown", "x").ok, false);
});

test("fixed questions skip account questions when the person already typed an account", () => {
  const draft = { ...createOnboardingDraft(), accounts: [{ name: "Joint", type: "bank", balance: "5", owner: "Me" }] };
  assert.deepEqual(fixedQuestionQueue(draft).map((question) => question.field), ["priorityCategories", "starterNodes"]);
});

test("the chat asks the model for JSON and reads both JSON and plain replies", () => {
  const messages = buildChatMessages([{ role: "user", text: "I rent and cycle" }], ["Rent"]);
  assert.equal(messages[0].role, "system");
  assert.match(messages[0].content, /Categories chosen so far: Rent/);
  assert.equal(messages.length, 2);
  assert.ok(!JSON.stringify(messages).match(/balance/i), "balances are never sent");
  assert.deepEqual(parseChatReply('{"reply":"Nice.","categories":["Bike","  Rent  "]}'), { reply: "Nice.", categories: ["Bike", "Rent"] });
  assert.deepEqual(parseChatReply("plain words"), { reply: "plain words", categories: [] });
  assert.deepEqual(splitCategoryLine("Sounds good.\nCategories: Bike, Rent"), { reply: "Sounds good.", categories: ["Bike", "Rent"] });
});

test("FenuOnDeviceAI.swift is compile-guarded and reports runtime availability", () => {
  const swift = read("ios/App/App/FenuOnDeviceAI.swift");
  assert.match(swift, /#if canImport\(FoundationModels\)/);
  assert.match(swift, /@available\(iOS 26\.0, \*\)/);
  assert.match(swift, /SystemLanguageModel\.default\.availability/);
  assert.match(swift, /jsName = "FenuOnDeviceAI"/);
  // Every FoundationModels symbol sits inside a canImport block.
  const outside = swift.replace(/#if canImport\(FoundationModels\)[\s\S]*?#endif/g, "");
  assert.ok(!/SystemLanguageModel|LanguageModelSession/.test(outside), "FoundationModels symbols outside the guard");
  assert.ok(!/NSLog|print\(/.test(swift), "prompts are never logged");
  const project = read("ios/App/App.xcodeproj/project.pbxproj");
  assert.equal(project.match(/FenuOnDeviceAI\.swift in Sources/g)?.length, 2);
  assert.equal(project.match(/path = FenuOnDeviceAI\.swift/g)?.length, 1);
});

test("on-device availability is 'unsupported' outside the native app", async () => {
  const { getOnDeviceAiAvailability } = await import("../app/book/apple-on-device-ai.ts");
  assert.equal(await getOnDeviceAiAvailability(), "unsupported");
  const source = read("app/book/apple-on-device-ai.ts");
  assert.match(source, /registerPlugin<FenuOnDeviceAIPlugin>\("FenuOnDeviceAI"\)/);
});

test("the first-run files stay exported until L3 swaps the mount", () => {
  assert.match(read("app/book/first-run-setup.tsx"), /export default function FirstRunSetup/);
  assert.match(read("app/book/first-run-setup.tsx"), /export \{ default as OnboardingFlow \} from "\.\/onboarding-flow"/);
  assert.match(flow, /export default function OnboardingFlow\(/);
  assert.match(flow, /onDone\(buildBookSeed\(/);
  assert.ok(!/saveBook|localStorage|writeBook/.test(flow.replace(/RESUME_KEY/g, "")), "the flow never writes the book");
});
