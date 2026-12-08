const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

async function main() {
  const root = path.resolve(__dirname, '../dist/monsterasp');
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, 'http://localhost');
    const filename = path.resolve(root, '.' + decodeURIComponent(url.pathname));
    if (!filename.startsWith(root + path.sep)) { response.writeHead(403).end(); return; }
    const target = fs.existsSync(filename) && fs.statSync(filename).isFile()
      ? filename : path.join(root, 'index.monsterasp.html');
    const type = { '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.html': 'text/html' }[path.extname(target)] || 'application/octet-stream';
    response.setHeader('Content-Type', type);
    fs.createReadStream(target).pipe(response);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || 'msedge' });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') console.error(message.text()); });
    const code = 'a'.repeat(32);
    const user = { id: 'test', nombre: 'Prueba', correo: 'test@example.invalid', rol: 'Administrador', permisos: ['*'], accesoTodosEventos: true, eventoIds: [] };
    await page.addInitScript(({ code, user }) => {
      localStorage.setItem('event-registration-pass:test', JSON.stringify({ codigo: code, correoConfirmacion: 'pendiente' }));
      localStorage.setItem('cf-auth-token', 'browser-test');
      localStorage.setItem('cf-auth-user', JSON.stringify(user));
    }, { code, user });
    const event = { id: 'test', nombre: 'Evento prueba', fechaInicio: '2026-12-08', fechaFin: '2026-12-20', lugar: 'Salon', estado: 'activo', sesiones: [], invitados: 2, confirmados: 0, presentes: 0, registro: { habilitado: true, etiqueta: 'Institucion', logo: '', imagenes: [], ubicaciones: {}, cargos: ['Invitado'] } };
    let newlyRegistered = false;
    let scopePayload;
    let admissionRequests = 0;
    await page.route('**/api/**', async route => {
      const url = new URL(route.request().url());
      let body = {};
      if (url.pathname === '/api/auth/me') body = user;
      else if (url.pathname === '/api/party-access') body = [{ id: 'ses_test', event_name: event.nombre, name: 'Fiesta', session_date: '2026-12-08', starts_at: '10:00:00', ends_at: '20:00:00' }];
      else if (url.pathname === '/api/party-access/ses_test/admitir') {
        admissionRequests++;
        assert.equal(route.request().postDataJSON().cedula, '00112345678');
        assert.equal(route.request().postDataJSON().puesto, 'Puerta A');
        if (admissionRequests > 1) {
          await route.fulfill({ status: 409, json: { error: 'Entrada ya registrada.' } });
          return;
        }
        body = { codigo: 'entrada_autorizada', nombre: 'Ana Prueba', entrada: '2026-12-08 12:00:00' };
      } else if (url.pathname === '/api/users') {
        if (route.request().method() === 'POST') {
          scopePayload = route.request().postDataJSON();
          body = { ...scopePayload, id: 'u_operator', activo: true, permisos: [], eventoIds: [scopePayload.eventoId] };
        } else {
          body = scopePayload ? [{ ...scopePayload, id: 'u_operator', activo: true, permisos: [], eventoIds: [scopePayload.eventoId] }] : [];
        }
      }
      else if (url.pathname === '/api/mail/settings') body = { smtp_host: 'mail.example.invalid', smtp_port: 465, smtp_username: 'postmaster@example.invalid', smtp_encryption: 'ssl', from_address: 'events@example.invalid', from_name: 'Eventos', public_base_url: base, has_password: true };
      else if (url.pathname === '/api/mail/events') body = [{ id: 'test', nombre: 'Evento prueba' }];
      else if (url.pathname === '/api/mail/messages') body = { items: [{ id: 'mail1', nombre: 'Persona pendiente', correo: 'test@example.invalid', evento: 'Evento prueba', enviado: null, intentos: 1, ultimoError: 'SMTP 535: autenticacion rechazada' }], total: 1, pagina: 1 };
      else if (url.pathname === '/api/mail/logs' || url.pathname.endsWith('/logs')) body = [{ id: 1, destinatario: 'test@example.invalid', estado: 'fallido', error: 'SMTP 535: autenticacion rechazada', creado: '2026-12-08 12:00:00' }];
      else if (url.pathname.endsWith('/retry')) body = { correoConfirmacion: 'enviado' };
      else if (url.pathname === '/api/mail/test') body = { ok: true };
      else if (url.pathname.endsWith('/email')) {
        await new Promise(resolve => setTimeout(resolve, 13000));
        body = { correoConfirmacion: 'enviado' };
      } else if (url.pathname.startsWith('/api/public/passes/')) body = { nombre: 'Persona prueba', evento: event.nombre, cargo: '', institucion: '', logo: '', fechaInicio: event.fechaInicio, fechaFin: event.fechaFin };
      else if (url.pathname.endsWith('/registration')) body = event;
      else if (url.pathname === '/api/events') body = [event];
      else if (url.pathname === '/api/events/test') body = event;
      else if (url.pathname.endsWith('/guests')) body = [
        { id: '1', nombre: 'Ana Prueba', cedula: 12345678901, tipo: null, institucion: null, correo: null, confirmacion: 'pendiente' },
        { id: '2', nombre: 'Luis Isaac Prueba', cedula: null, tipo: 'Prensa', institucion: 'Medio', correo: null, confirmacion: 'aceptado' },
      ];
      if (url.pathname.endsWith('/guests') && newlyRegistered) body.push({ id: '3', nombre: 'Nueva Inscripcion', cedula: '99999999999', tipo: 'Estandar', institucion: '', confirmacion: 'aceptado' });
      await route.fulfill({ json: body });
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    await page.goto(base + '/inscripcion/test');
    await page.getByText('Registro confirmado', { exact: true }).waitFor();
    await page.reload();
    await page.getByText('Registro confirmado', { exact: true }).waitFor();
    assert((await page.getByRole('link', { name: 'Abrir enlace del pase' }).getAttribute('href')).includes(code));
    await page.getByRole('button', { name: 'Reintentar envío' }).click();
    await page.getByText('Enviamos el pase a tu correo.').waitFor({ timeout: 20000 });
    await page.goto(base + '/invitados');
    const search = page.getByPlaceholder('Buscar invitado...');
    await search.waitFor();
    await search.fill('12345678901');
    await page.getByText('Ana Prueba', { exact: true }).waitFor();
    await search.fill('prensa');
    await page.getByText('Luis Isaac Prueba', { exact: true }).waitFor();
    await search.fill('Luis Prueba');
    await page.getByText('Luis Isaac Prueba', { exact: true }).waitFor();
    await search.fill('');
    newlyRegistered = true;
    await page.getByRole('button', { name: 'Actualizar', exact: true }).click();
    await page.getByText('Nueva Inscripcion', { exact: true }).waitFor();
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async (value) => sessionStorage.setItem('copied-test-link', value) },
      });
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(base + '/eventos');
    const registrationLink = page.getByRole('link', { name: 'Abrir inscripción' });
    assert.equal(await registrationLink.getAttribute('href'), '/inscripcion/test');
    assert.equal(await registrationLink.getAttribute('target'), '_blank');
    await page.getByRole('button', { name: 'Copiar enlace', exact: true }).click();
    assert.equal(await page.evaluate(() => sessionStorage.getItem('copied-test-link')), base + '/inscripcion/test');
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Event shortcuts must fit on mobile');
    await page.setViewportSize({ width: 1280, height: 840 });
    await page.goto(base + '/eventos/test');
    await registrationLink.waitFor();
    const eventSearch = page.getByPlaceholder('Buscar por nombre, cedula...');
    await eventSearch.waitFor();
    await eventSearch.fill('sin coincidencia');
    await page.getByText('No hay asistentes que coincidan.', { exact: true }).waitFor();
    await eventSearch.fill('Luis Prueba');
    await page.getByText('Luis Isaac Prueba', { exact: true }).waitFor();
    await page.goto(base + '/correo');
    await page.getByText('Persona pendiente', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Historial de Persona pendiente' }).click();
    await page.getByRole('dialog').getByText('SMTP 535: autenticacion rechazada').waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Reintentar', exact: true }).click();
    await page.getByText('El servidor SMTP acepto el correo', { exact: true }).waitFor();
    await page.getByRole('tab', { name: 'Configuracion SMTP' }).click();
    assert.equal(await page.locator('#smtp_password').inputValue(), '');
    await page.locator('#smtp_password').fill('new-test-password');
    await page.getByRole('button', { name: 'Guardar configuracion' }).click();
    await page.getByText('Configuracion SMTP guardada', { exact: true }).waitFor();
    assert.equal(await page.locator('#smtp_password').inputValue(), '');
    await page.setViewportSize({ width: 390, height: 844 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Mobile layout must fit');
    await page.setViewportSize({ width: 1280, height: 840 });
    await page.goto(base + '/asistencia');
    await page.locator('#party-session').click();
    await page.getByRole('option', { name: /Evento prueba · 2026-12-08/ }).click();
    await page.getByLabel('Puesto', { exact: true }).fill('Puerta A');
    const documentInput = page.locator('#party-document');
    await documentInput.fill('00112345678');
    await documentInput.press('Enter');
    await page.getByText('Entrada autorizada · Ana Prueba').waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'party-document');
    assert.equal(await documentInput.inputValue(), '');
    assert.equal(admissionRequests, 1);
    assert.equal(await page.getByRole('button', { name: /registrar banda/i }).count(), 0);
    await page.keyboard.insertText('00112345678');
    await page.keyboard.press('Enter');
    await page.getByText('Entrada ya registrada.', { exact: true }).waitFor();
    await page.goto(base + '/usuarios');
    await page.getByLabel('Nombre', { exact: true }).fill('Operador prueba');
    await page.getByLabel('Correo', { exact: true }).fill('operator@example.invalid');
    await page.getByLabel('Rol', { exact: true }).selectOption('Gestor de eventos');
    await page.getByLabel('Acceso a eventos').selectOption('test');
    await page.getByRole('button', { name: 'Crear', exact: true }).click();
    await page.getByRole('row', { name: /Operador prueba.*Evento prueba/ }).waitFor();
    assert.equal(scopePayload.eventoId, 'test');
    assert.equal(scopePayload.accesoTodosEventos, false);
    assert.deepEqual(errors, []);
    console.log('OK: pase, reintento lento, filtros, actualizacion y centro de correo (historial, reintento, SMTP y movil). APIs simuladas; no se enviaron correos.');
    console.log('OK: puerta con Enter, foco recuperado, aviso de duplicado y alta con acceso a un evento.');
  } finally {
    if (browser) await browser.close();
    server.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
