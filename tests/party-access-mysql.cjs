const assert = require("node:assert/strict");
const { spawn, spawnSync } = require("node:child_process");
const { cpSync, mkdtempSync, readFileSync, rmSync } = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");

const mysqlBin = process.env.PARTY_TEST_MYSQL_BIN || "C:/Program Files/MySQL/MySQL Server 8.0/bin";
const source = path.resolve(__dirname, "../backend");
const password = "Isolated-test-only!";
const email = (name) => `${name}@example.invalid`;

async function availablePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

function run(command, args, input) {
  const result = spawnSync(command, args, { encoding: "utf8", input, timeout: 45_000, windowsHide: true });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result.stdout.trimEnd();
}

function readSql(name) {
  return readFileSync(path.join(source, "database", name), "utf8");
}

async function stop(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exit = new Promise(resolve => child.once("close", resolve));
  child.kill();
  await exit;
}

async function main() {
  const temp = mkdtempSync(path.join(os.tmpdir(), "asde-party-test-"));
  const databaseDir = path.join(temp, "mysql");
  const apiDir = path.join(temp, "api");
  const mysqlPort = await availablePort();
  const children = [];
  const mysqlArgs = ["--no-defaults", "--protocol=TCP", "--host=127.0.0.1", `--port=${mysqlPort}`, "--user=root", "--batch", "--skip-column-names"];
  const mysql = (sql, args = []) => run(path.join(mysqlBin, "mysql.exe"), [...mysqlArgs, ...args], sql);
  let serverStarted = false;
  try {
    // Only a brand-new data directory and loopback are used. Production env files are excluded.
    const server = path.join(mysqlBin, "mysqld.exe");
    run(server, ["--no-defaults", "--no-monitor", "--initialize-insecure", `--datadir=${databaseDir}`, `--log-error=${path.join(temp, "init.log")}`]);
    children.push(spawn(server, ["--no-defaults", "--no-monitor", `--datadir=${databaseDir}`, `--port=${mysqlPort}`,
      "--bind-address=127.0.0.1", "--mysqlx=OFF", `--log-error=${path.join(temp, "server.log")}`], { windowsHide: true, stdio: "ignore" }));
    let ready = false;
    for (let i = 0; i < 80 && !ready; i++) {
      const result = spawnSync(path.join(mysqlBin, "mysql.exe"), [...mysqlArgs, "--connect-timeout=1", "-e", "SELECT 1"], { windowsHide: true });
      ready = result.status === 0;
      if (!ready) await delay(250);
    }
    assert(ready, "Isolated MySQL failed to start.");
    serverStarted = true;
    mysql("CREATE DATABASE party_api_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;");
    mysql(readSql("schema.sql"), ["party_api_test"]);
    mysql(readSql("2026-12-08-party-access.sql"), ["party_api_test"]);
    for (const folder of ["src", "public"]) cpSync(path.join(source, folder), path.join(apiDir, folder), { recursive: true });
    cpSync(path.join(source, "config/config.php"), path.join(apiDir, "config/config.php"));
    const hash = run("php", ["-r", `echo password_hash('${password}', PASSWORD_DEFAULT);`]);
    const now = new Date();
    const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Santo_Domingo" }).format(now);
    const day = (offset) => new Date(Date.parse(today + "T12:00:00Z") + offset * 86_400_000).toISOString().slice(0, 10);
    const second = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Santo_Domingo", hourCycle: "h23", timeStyle: "medium" }).format(now);
    assert(second !== "23:59:59", "Run the test outside the last second of the day.");
    mysql(`
      INSERT INTO users (id,name,role,email,password_hash) VALUES
       ('admin','Admin','Administrador','${email("admin")}','${hash}'),
       ('north','North','Gestor de eventos','${email("north")}','${hash}'),
       ('south','South','Gestor de eventos','${email("south")}','${hash}'),
       ('blocked','Blocked','Gestor de eventos','${email("blocked")}','${hash}'),
       ('viewer','Viewer','Gestor de eventos','${email("viewer")}','${hash}');
      INSERT INTO user_permissions (user_id,permission_key) VALUES
       ('north','attendance.manage'),('south','attendance.manage'),('blocked','attendance.manage'),('viewer','guests.view');
      INSERT INTO guest_types (id,name) VALUES ('std','Estandar');
      INSERT INTO events (id,name,starts_on,ends_on,location,status) VALUES
       ('today','Fiesta principal','${today}','${today}','Prueba','activo'),
       ('tomorrow','Fiesta siguiente','${day(1)}','${day(1)}','Prueba','activo'),
       ('later','Tercera fiesta','${day(2)}','${day(2)}','Prueba','activo');
      INSERT INTO user_event_access (user_id,event_id) VALUES
       ('north','today'),('south','today'),('south','tomorrow'),('viewer','today');
      INSERT INTO event_sessions (id,event_id,name,session_date,starts_at,ends_at) VALUES
       ('s1','today','Principal','${today}','00:00:00','23:59:59'),
       ('s2','tomorrow','Siguiente','${day(1)}','00:00:00','23:59:59'),
       ('s3','later','Tercera','${day(2)}','00:00:00','23:59:59');
      INSERT INTO guests (id,event_id,guest_type_id,name,document_id)
       VALUES ('existing','today','std','Invitado existente','001-1234567-8');
    `, ["party_api_test"]);
    const env = { ...process.env, DB_CONNECTION_STRING: "", DB_HOST: "127.0.0.1", DB_PORT: String(mysqlPort),
      DB_NAME: "party_api_test", DB_USER: "root", DB_PASS: "", DB_SSL_MODE: "disabled", APP_DEBUG: "false" };
    const endpoints = [];
    for (let i = 0; i < 2; i++) {
      const port = await availablePort();
      const host = `http://127.0.0.1:${port}`;
      children.push(spawn("php", ["-S", `127.0.0.1:${port}`, "-t", "public", "public/index.php"],
        { cwd: apiDir, env, windowsHide: true, stdio: "ignore" }));
      endpoints.push(host);
      let running = false;
      for (let attempt = 0; attempt < 30 && !running; attempt++) {
        try { running = (await fetch(host + "/api/db-health")).ok; } catch { /* Wait for PHP. */ }
        if (!running) await delay(200);
      }
      assert(running, "Isolated PHP failed to start.");
    }

    async function request(serverIndex, route, { token, data } = {}) {
      const response = await fetch(endpoints[serverIndex] + "/api" + route, {
        method: data ? "POST" : "GET",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: data ? JSON.stringify(data) : undefined, signal: AbortSignal.timeout(30_000),
      });
      return { status: response.status, body: await response.json() };
    }
    async function login(name) {
      const result = await request(0, "/auth/login", { data: { correo: email(name), password } });
      assert.equal(result.status, 200);
      return result.body.token;
    }
    const [admin, north, south, blocked, viewer] = await Promise.all(["admin","north","south","blocked","viewer"].map(login));
    const groups = [
      { sesionId: "s1", invitados: [{ cedula: "00112345678", nombre: "Invitado existente" }] },
      { sesionId: "s2", invitados: [{ cedula: "00212345678", nombre: "Invitado de mañana" }] },
      { sesionId: "s3", invitados: [{ cedula: "00312345678", nombre: "Invitado futuro" }] },
    ];
    const invalid = structuredClone(groups);
    invalid[1].invitados[0].cedula = "001-1234567-8";
    assert.equal((await request(0, "/party-access", { token: admin, data: { fiestas: invalid } })).status, 422);
    assert.equal((await request(0, "/party-access", { token: north, data: { fiestas: groups } })).status, 403);
    // Add synthetic records to exercise the actual bulk path at event scale.
    for (let i = 0; i < 3997; i++) {
      groups[i % 3].invitados.push({ cedula: String(70000000000 + i), nombre: `Persona ficticia ${i}` });
    }
    const started = performance.now();
    const imported = await request(0, "/party-access", { token: admin, data: { fiestas: groups } });
    assert.deepEqual(imported, { status: 201, body: { importados: 4000 } });
    const importMs = Math.round(performance.now() - started);
    assert.equal(mysql("SELECT COUNT(*) FROM guests;", ["party_api_test"]), "4000");
    assert.equal((await request(0, "/party-access")).status, 401);
    assert.equal((await request(0, "/party-access", { token: viewer })).status, 403);
    assert.deepEqual((await request(0, "/party-access", { token: north })).body.map(item => item.id), ["s1"]);
    const admit = (index, token, session, cedula, motivo) => request(index, `/party-access/${session}/admitir`,
      { token, data: { cedula, puesto: `Puerta ${index + 1}`, ...(motivo ? { motivo } : {}) } });
    assert.equal((await admit(0, blocked, "s1", "00112345678")).body.codigo, "evento_no_asignado");
    assert.equal((await admit(0, north, "s1", "00212345678")).body.codigo, "otra_fiesta");
    assert.equal((await admit(0, north, "s1", "09912345678")).body.codigo, "sin_invitacion");
    assert.equal((await admit(1, south, "s2", "00212345678")).body.codigo, "dia_incorrecto");
    assert.equal((await admit(1, south, "s1", "00112345678", "Excepción")).status, 403);
    assert.equal((await admit(1, admin, "s2", "00212345678", "Excepción")).body.codigo, "dia_incorrecto");
    const winner = await Promise.all([admit(0, north, "s1", "001-1234567-8"), admit(1, south, "s1", "00112345678")]);
    assert.deepEqual(winner.map(item => item.status).sort(), [200,409]);
    assert.equal(winner.find(item => item.status === 200).body.codigo, "entrada_autorizada");
    assert.equal(winner.find(item => item.status === 409).body.codigo, "entrada_duplicada");
    assert.equal(mysql("SELECT COUNT(*) FROM attendance_logs WHERE guest_id='existing' AND action='entrada';", ["party_api_test"]), "1");
    assert.equal(mysql("SELECT COUNT(*) FROM party_admissions WHERE guest_id='existing' AND operator_id IN ('north','south') AND station IN ('Puerta 1','Puerta 2');", ["party_api_test"]), "1");
    assert.equal((await request(0, "/guests/existing/check-in", { token: north, data: {} })).status, 409);
    // All 20 requests must succeed even when two doors share the same session.
    for (let i = 0; i < 20; i += 2) {
      const results = await Promise.all([admit(0,north,"s1",String(70000000000 + 3*i)),
        admit(1,south,"s1",String(70000000000 + 3*(i + 1)))]);
      assert.deepEqual(results.map(result => result.status), [200,200]);
    }
    console.log(`OK: 4000 asignaciones en ${importMs} ms (MySQL local), dos puertas, un único ingreso concurrente, alcance, día y auditoría.`);
  } finally {
    const databaseProcess = children.shift();
    for (const child of children.reverse()) await stop(child);
    try {
      if (serverStarted) {
        const exit = new Promise(resolve => databaseProcess.once("close", resolve));
        mysql("SHUTDOWN;");
        if (databaseProcess.exitCode === null) {
          await Promise.race([exit, delay(5000, undefined, { ref: false })]);
        }
      }
    } finally {
      await stop(databaseProcess);
    }
    const root = path.resolve(os.tmpdir());
    const relative = path.relative(root, path.resolve(temp));
    if (relative.startsWith("asde-party-test-") && !relative.includes(path.sep)) {
      rmSync(temp, { recursive: true, force: true, maxRetries: 20, retryDelay: 150 });
    }
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
