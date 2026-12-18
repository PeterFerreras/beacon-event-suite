const assert = require("node:assert/strict");
const { spawn, spawnSync } = require("node:child_process");
const { mkdirSync, mkdtempSync, readFileSync, writeFileSync } = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const { randomBytes, randomUUID } = require("node:crypto");
const { setTimeout: delay } = require("node:timers/promises");

const repo = path.resolve(__dirname, "..");
const workRoot = process.env.CEDULADO_TEST_WORK;
const mariaBin = process.env.CEDULADO_TEST_MARIADB_BIN;
const php = process.env.CEDULADO_TEST_PHP;
assert(workRoot && mariaBin && php, "Set CEDULADO_TEST_WORK, CEDULADO_TEST_MARIADB_BIN and CEDULADO_TEST_PHP.");
mkdirSync(workRoot, { recursive: true });
const work = mkdtempSync(path.join(workRoot, "cedulado-test-"));
const app = path.join(repo, "dist", "monsterasp");
const dataDir = path.join(work, "database");
const password = randomBytes(16).toString("hex");
const children = [];
const phpFlags = ["-d", `extension_dir=${path.join(path.dirname(php), "ext")}`, "-d", "extension=pdo_mysql"];

async function port() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  const { port: value } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return value;
}

function run(executable, args, input) {
  const job = spawnSync(executable, args, { input, encoding: "utf8", timeout: 45000, windowsHide: true });
  if (job.error) throw job.error;
  assert.equal(job.status, 0, job.stderr || job.stdout);
  return job.stdout.trim();
}

function start(executable, args, options = {}) {
  const job = spawn(executable, args, { stdio: "ignore", windowsHide: true, ...options });
  children.push(job);
  return job;
}

async function until(work) {
  for (let i = 0; i < 80; i++) {
    if (await work()) return;
    await delay(250);
  }
  throw new Error("Fixture service did not become ready.");
}

async function request(base, requestPath, method, token, body, status = 200) {
  const response = await fetch(base + requestPath, {
    method, headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body && !(body instanceof URLSearchParams) ? { "Content-Type": "application/json" } : {}),
    },
    body: body instanceof URLSearchParams ? body : body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  assert.equal(response.status, status, `${method} ${requestPath}: ${text}`);
  if (requestPath.startsWith("/api/cedulado/")) assert.equal(response.headers.get("cache-control"), "no-store");
  return response.headers.get("content-type")?.includes("application/json") ? JSON.parse(text) : text;
}

async function main() {
  const [databasePort, firstPort, secondPort] = await Promise.all([port(), port(), port()]);
  const client = path.join(mariaBin, "mariadb.exe");
  const mysqlArgs = ["--no-defaults", "--protocol=TCP", "--host=127.0.0.1", `--port=${databasePort}`, "--user=root", `--password=${password}`, "--batch", "--skip-column-names"];
  const sql = (query, db = true) => run(client, db ? [...mysqlArgs, "cedulado_test"] : mysqlArgs, query);
  run(path.join(mariaBin, "mariadb-install-db.exe"), [`--datadir=${dataDir}`, `--password=${password}`, `--port=${databasePort}`]);
  start(path.join(mariaBin, "mariadbd.exe"), ["--no-defaults", `--datadir=${dataDir}`, `--port=${databasePort}`, "--bind-address=127.0.0.1", `--log-error=${path.join(work, "db.log")}`]);
  await until(() => spawnSync(client, [...mysqlArgs, "-e", "SELECT 1"], { windowsHide: true }).status === 0);
  sql("CREATE DATABASE cedulado_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;", false);
  for (const migration of ["schema.sql", "2026-12-08-party-access.sql", "2026-12-10-event-access.sql", "2026-12-17-cedulado.sql", "2026-12-17-cedulado.sql", "2026-12-17-cedulado-groups.sql", "2026-12-17-cedulado-preparation.sql"]) {
    sql(readFileSync(path.join(repo, "backend", "database", migration), "utf8"));
  }
  const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Santo_Domingo" }).format(new Date());
  const hash = run(php, ["-r", `echo password_hash('${password}', PASSWORD_DEFAULT);`]);
  sql(`
    INSERT INTO users (id,name,email,role,password_hash) VALUES
      ('admin','Fixture Admin','admin@example.invalid','Administrador','${hash}'),
      ('operator','Fixture Operator','operator@example.invalid','Operador','${hash}');
    INSERT INTO user_permissions (user_id,permission_key) VALUES ('operator','attendance.manage'),('operator','events.view');
    INSERT INTO guest_types (id,name) VALUES ('standard','Estandar');
    INSERT INTO events (id,name,starts_on,ends_on,location,status,requires_confirmation) VALUES
      ('a','Evento de prueba A','${day}','${day}','Prueba','activo',1),
      ('b','Evento de prueba B','${day}','${day}','Prueba','activo',1),
      ('load','Directorio sintético','${day}','${day}','Prueba','activo',1),
      ('party','Fiesta de prueba','${day}','${day}','Prueba','activo',1);
    INSERT INTO user_event_access (user_id,event_id) VALUES ('operator','a');
    INSERT INTO event_sessions (id,event_id,name,session_date,starts_at,ends_at) VALUES
      ('party1','party','Principal','${day}','00:00:00','23:59:59');
    INSERT INTO guests (id,event_id,guest_type_id,name,document_id,email,phone,confirmation) VALUES
      ('a1','a','standard','Invitado Alfa','00000000011','fixture@example.invalid','0000000000','aceptado'),
      ('a2','a','standard','Invitado Delta','00000000012',NULL,NULL,'aceptado'),
      ('a3','a','standard','Invitado Rechazado','00000000013',NULL,NULL,'rechazado'),
      ('a4','a','standard','Duplicado C','00000000014',NULL,NULL,'aceptado'),
      ('a5','a','standard','Duplicado D','000-0000001-4',NULL,NULL,'aceptado'),
      ('b1','b','standard','Invitado Otro Evento','00000000021',NULL,NULL,'aceptado'),
      ('p1','party','standard','Invitado Fiesta','00000000031',NULL,NULL,'aceptado');
    INSERT INTO party_sessions VALUES ('party1','fixture');
    INSERT INTO party_invites VALUES ('fixture','00000000031','party1','p1');
  `);
  const synthetic = Array.from({ length: 4814 }, (_, index) =>
    `('load${index}','load','standard','Registro sintético ${index}','${String(index).padStart(11, "0")}','aceptado')`);
  sql("INSERT INTO guests (id,event_id,guest_type_id,name,document_id,confirmation) VALUES " + synthetic.join(",") + ";");
  const apk = path.join(work, "fixture.apk");
  writeFileSync(apk, "Synthetic APK fixture");
  const router = path.join(work, "router.php");
  writeFileSync(router, `<?php
    $path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
    if (str_starts_with($path,'/api/')) { require ${JSON.stringify(repo.replaceAll("\\","/") + "/backend/public/index.php")}; return; }
    if (str_ends_with($path,'.apk')) { http_response_code(404); return; }
    if (is_file($_SERVER['DOCUMENT_ROOT'].$path)) return false;
    header('Content-Type: text/html; charset=UTF-8');
    readfile($_SERVER['DOCUMENT_ROOT'].'/index.monsterasp.html');
  `);
  const base = `http://127.0.0.1:${firstPort}`;
  const other = `http://127.0.0.1:${secondPort}`;
  for (const p of [firstPort, secondPort]) {
    start(php, [...phpFlags, "-S", `127.0.0.1:${p}`, "-t", app, router], { env: {
      ...process.env, APP_DEBUG: "true", DB_CONNECTION_STRING: "", DB_HOST: "127.0.0.1", DB_PORT: String(databasePort),
      DB_NAME: "cedulado_test", DB_USER: "root", DB_PASS: password, DB_SSL_MODE: "disabled", CEDULADO_APK_PATH: apk,
      CEDULADO_GROUP_APK_PATH: apk,
    } });
  }
  await until(async () => {
    try { return (await fetch(base + "/api/health")).ok; } catch { return false; }
  });

  const post = (p, token, data, status, host = base) => request(host, p, "POST", token, data, status);
  const login = (email) => post("/api/auth/login", "", { correo: email, password });
  const admin = await login("admin@example.invalid");
  const operator = await login("operator@example.invalid");
  const adminPath = (id) => `/api/cedulado/events/${id}`;
  const code = (id, kind = "activation") => post(adminPath(id) + "/codes", admin.token,
    { label: "Puesto de prueba", kind, expiresAt: Math.floor(Date.now()/1000)+7200 }, 201);
  const activate = (credential, token, status = 200) => post("/api/cedulado/activate", "", { code: credential, token }, status);
  const attempt = (document) => ({ id: randomUUID(), document, time: Math.floor(Date.now()/1000) });
  const sync = (token, attempts = [], status = 200, host = base) => post("/api/cedulado/sync", token, { attempts }, status, host);
  const token = () => randomBytes(32).toString("hex");

  const groupInvite = token();
  const groupCode = "fixture-group";
  const oneClaim = token();
  const twoClaim = token();
  sql(`INSERT INTO cedulado_groups (id,event_id,invite_hash,access_hash,label,seat_limit,activation_starts_at,expires_at,revoked_at)
    VALUES ('fixture-group','b',SHA2('${groupInvite}',256),
    SHA2(CONCAT('${groupInvite}',CHAR(10),'${groupCode}'),256),'Fixture group',2,
    UNIX_TIMESTAMP()+60,UNIX_TIMESTAMP()+1800,NULL);`);
  const groupEnroll = (claim, status = 200, code = groupCode) =>
    post("/api/cedulado/group-enroll", "", { invite: groupInvite, claim, code }, status);
  await groupEnroll(oneClaim, 403, "wrong");
  const enrollment = await groupEnroll(oneClaim);
  const accessOnly = await post("/api/cedulado/group-enroll", "", { invite: groupInvite, claim: oneClaim, code: groupCode, download: false });
  assert.equal(accessOnly.ticket, null);
  assert.equal(accessOnly.activationCode, enrollment.activationCode);
  const secondEnrollment = await groupEnroll(twoClaim);
  assert.notEqual(enrollment.activationCode, secondEnrollment.activationCode);
  await groupEnroll(token(), 409);
  sql("UPDATE cedulado_groups SET seat_limit=NULL WHERE id='fixture-group';");
  await groupEnroll(token());
  await activate(enrollment.activationCode, token(), 403);
  sql("UPDATE cedulado_groups SET preparation_starts_at=1 WHERE id='fixture-group';");
  const groupDevice = token();
  const prepared = await activate(enrollment.activationCode, groupDevice);
  assert.equal(prepared.eventId, "b");
  assert.deepEqual(prepared.guests, []);
  assert.equal(prepared.expiresAt, prepared.authorizationEndsAt);
  const premature = await sync(groupDevice, [attempt("00000000021")]);
  assert.equal(premature.results[0].status, "fuera_de_vigencia");
  assert.deepEqual(premature.guests, []);
  sql("UPDATE cedulado_groups SET activation_starts_at=1 WHERE id='fixture-group';");
  const groupSnapshot = await sync(groupDevice);
  assert.equal(groupSnapshot.eventId, "b");
  assert.equal(groupSnapshot.guests.length, 1);
  assert.equal(await post("/api/cedulado/download", "", new URLSearchParams({ ticket: enrollment.ticket })), "Synthetic APK fixture");
  const updateEnrollment = await groupEnroll(oneClaim);
  assert.equal(updateEnrollment.activationCode, enrollment.activationCode);
  assert.notEqual(updateEnrollment.ticket, enrollment.ticket);
  await post("/api/cedulado/download", "", new URLSearchParams({ ticket: enrollment.ticket }), 403);
  assert.equal(await post("/api/cedulado/download", "", new URLSearchParams({ ticket: updateEnrollment.ticket })), "Synthetic APK fixture");
  await request(base, adminPath("b") + "/groups/fixture-group", "DELETE", admin.token);
  await groupEnroll(oneClaim, 403);
  await sync(groupDevice, [], 403);
  await post("/api/cedulado/download", "", new URLSearchParams({ ticket: secondEnrollment.ticket }), 403);

  const loadCode = await code("load");
  assert.equal((await activate(loadCode.code, token())).guests.length, 4814);
  await request(base, adminPath("a"), "GET", operator.token, undefined, 403);
  await post(adminPath("b") + "/web", operator.token, { token: token() }, 403);
  const firstCode = await code("a");
  const secondCode = await code("a");
  const firstToken = token(), secondToken = token();
  const first = await activate(firstCode.code, firstToken);
  assert.equal(first.eventId, "a");
  assert.equal(first.guests.length, 4);
  assert(first.guests.some((guest) => guest.status === "invitado_duplicado"));
  assert(first.guests.every((guest) => !("email" in guest) && !("phone" in guest)));
  assert(!JSON.stringify(first).includes("Otro Evento"));
  assert.equal((await activate(firstCode.code, firstToken)).deviceId, first.deviceId);
  await activate(firstCode.code, token(), 403);
  const second = await activate(secondCode.code, secondToken);
  await request(base, "/api/events/b/guests", "GET", firstToken, undefined, 401);
  await sync(token(), [], 401);
  const checks = [attempt("00000000011"), attempt("00000000011")];
  const results = await Promise.all([sync(firstToken, [checks[0]]), sync(secondToken, [checks[1]], 200, other)]);
  assert.deepEqual(results.map((result) => result.results[0].status).sort(), ["entrada_autorizada", "entrada_duplicada"]);
  assert.equal((await sync(firstToken, [checks[0]])).results[0].status, results[0].results[0].status);
  assert.equal(sql("SELECT COUNT(*) FROM attendance_logs WHERE guest_id='a1';"), "1");
  const lightweight = await post("/api/cedulado/sync", firstToken, { attempts: [], includeDirectory: false });
  assert.equal(lightweight.guests, null);
  const batch = await sync(firstToken, [attempt("00000000021"), attempt("00000000013"), attempt("00000000014")]);
  assert.deepEqual(batch.results.map((result) => result.status), ["sin_invitacion", "invitacion_no_confirmada", "invitado_duplicado"]);

  const downloadCode = await code("a","download");
  await activate(downloadCode.code, token(), 403);
  await request(base, "/fixture.apk", "GET", "", undefined, 404);
  const ticket = await post("/api/cedulado/download-ticket", "", { code: downloadCode.code }, 201);
  assert.equal(await post("/api/cedulado/download", "", new URLSearchParams({ ticket: ticket.ticket })), "Synthetic APK fixture");
  await post("/api/cedulado/download", "", new URLSearchParams({ ticket: ticket.ticket }), 403);
  await post("/api/cedulado/download-ticket", "", { code: downloadCode.code }, 403);
  const expired = await post("/api/cedulado/download-ticket", "", { code: (await code("a","download")).code }, 201);
  sql("UPDATE cedulado_downloads SET expires_at=1 WHERE used_at IS NULL;");
  await post("/api/cedulado/download", "", new URLSearchParams({ ticket: expired.ticket }), 403);

  const partyCode = await code("party");
  const partyToken = token();
  await activate(partyCode.code, partyToken);
  assert.equal((await sync(partyToken, [attempt("00000000031")])).results[0].status, "entrada_autorizada");
  await post("/api/party-access/party1/admitir", admin.token, { cedula: "00000000031", puesto: "Validación" }, 409);

  if (process.env.CEDULADO_TEST_PLAYWRIGHT && process.env.CEDULADO_TEST_BROWSER) {
    const { chromium } = require(process.env.CEDULADO_TEST_PLAYWRIGHT);
    const browser = await chromium.launch({ executablePath: process.env.CEDULADO_TEST_BROWSER, headless: true });
    try {
      const context = await browser.newContext();
      const page = await context.newPage();
      const browserCode = await code("a", "download");
      await page.goto(base + "/descargar-cedulado");
      await page.getByLabel("Código de descarga").fill(browserCode.code);
      page.once("dialog", (dialog) => void dialog.dismiss());
      await page.getByRole("button", { name: "Descargar APK" }).click();
      const download = page.waitForEvent("download");
      page.once("dialog", (dialog) => void dialog.accept());
      await page.getByRole("button", { name: "Descargar APK" }).click();
      assert.equal((await download).suggestedFilename(), "CedulaDO.apk");
      await page.addInitScript((session) => {
        if (!localStorage.getItem("cf-auth-token")) {
          localStorage.setItem("cf-auth-token", session.token);
          localStorage.setItem("cf-auth-user", JSON.stringify(session.user));
        }
      }, operator);
      await page.goto(base + "/eventos/a");
      await page.getByRole("button", { name: "Preparar validación sin conexión" }).click();
      await page.getByText(/Vigencia sin conexión hasta/).waitFor();
      await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
      await context.setOffline(true);
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.getByText("Sin conexión", { exact: true }).waitFor();
      await page.getByPlaceholder("Buscar por nombre, cedula...").fill("Invitado Delta");
      await page.getByRole("button", { name: "Registrar entrada de Invitado Delta" }).click();
      await page.getByRole("button", { name: "Confirmar entrada", exact: true }).click();
      await page.getByText("Pendiente de sincronizar", { exact: true }).waitFor();
      const sealed = await page.evaluate(() => new Promise((resolve) => {
        const opening = indexedDB.open("cedulado-event-access", 1);
        opening.onsuccess = () => {
          const read = opening.result.transaction("authorizations").objectStore("authorizations").getAll();
          read.onsuccess = () => resolve(read.result.length === 1 && !read.result[0].key.extractable &&
            read.result[0].data instanceof ArrayBuffer && !("guests" in read.result[0]));
        };
      }));
      assert(sealed, "IndexedDB must only hold ciphertext and a nonextractable key.");
      assert.equal((await sync(firstToken, [attempt("00000000012")])).results[0].status, "entrada_autorizada");
      await context.setOffline(false);
      await page.getByText("0 pendientes de sincronizar · 1 requieren revisión", { exact: true }).waitFor();
      assert.equal(sql("SELECT COUNT(*) FROM attendance_logs WHERE guest_id='a2';"), "1");
      const { devices } = await request(base, adminPath("a"), "GET", admin.token);
      const web = devices.find(({ label }) => label === "Navegador");
      assert(web);
      await request(base, adminPath("a") + "/devices/" + web.id, "DELETE", admin.token);
      await page.getByRole("button", { name: "Sincronizar", exact: true }).click();
      await page.getByRole("button", { name: "Preparar validación sin conexión" }).waitFor();
      await page.getByRole("button", { name: "Preparar validación sin conexión" }).click();
      await page.getByText(/Vigencia sin conexión hasta/).waitFor();
      await page.clock.install();
      await context.setOffline(true);
      await page.clock.fastForward(3 * 60 * 60 * 1000);
      await page.getByText(/Autorización sin conexión no disponible o vencida|Este evento no tiene una autorización sin conexión vigente/i).waitFor();
      await page.clock.fastForward(30_000);
      await page.waitForFunction(() => new Promise((resolve) => {
        const opening = indexedDB.open("cedulado-event-access", 1);
        opening.onsuccess = () => {
          const count = opening.result.transaction("authorizations").objectStore("authorizations").count();
          count.onsuccess = () => { opening.result.close(); resolve(count.result === 0); };
        };
      }));
      const apiCached = await page.evaluate(async () => {
        const all = await Promise.all((await caches.keys()).map(async (name) => (await (await caches.open(name)).keys())));
        return all.flat().some((entry) => new URL(entry.url).pathname.startsWith("/api/"));
      });
      assert.equal(apiCached, false);
      console.log("Browser: confirmed download, offline reload and existing search, encrypted queue, reconnection, conflict, revocation, local expiry and no API cache.");
    } finally {
      await browser.close();
    }
  }

  await request(base, adminPath("a") + "/devices/" + second.deviceId, "DELETE", admin.token);
  await sync(secondToken, [], 403);
  sql("UPDATE cedulado_devices SET expires_at=1 WHERE id='" + first.deviceId + "';");
  await sync(firstToken, [], 403);
  const records = await request(base, adminPath("a"), "GET", admin.token);
  assert(records.codes.every((record) => !("secret_hash" in record)));
  assert(records.devices.every((record) => !("token_hash" in record)));
  console.log("API: additive migrations, scoped activation, minimized data, duplicate race, replay, party control, expiry, revocation and one-use download.");
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => {
  for (const child of children.reverse()) child.kill();
});
