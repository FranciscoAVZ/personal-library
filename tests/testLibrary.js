const { Builder, By, until } = require('selenium-webdriver');

(async function runTests() {
  const driver = await new Builder().forBrowser('chrome').build();
  const baseUrl = 'http://localhost:3000'; 

  async function safeClick(el, timeout = 5000) {
    try {
      await driver.wait(until.elementIsVisible(el), timeout);
      await driver.wait(until.elementIsEnabled(el), timeout);
      await el.click();
    } catch (err) {
      await driver.executeScript(
        "arguments[0].scrollIntoView({block:'center'}); arguments[0].click();",
        el
      );
    }
  }

  try {
    
    console.log('Ejecutando TC01: Registrar usuario nuevo');
    await driver.get(`${baseUrl}/register`);

    // Email único para evitar duplicados en corridas repetidas
    const uniqueEmail = `Alturito${Date.now()}@gmail.com`;

    await driver.wait(until.elementLocated(By.name('name')), 5000);
    await driver.findElement(By.name('name')).sendKeys('Arturo');
    await driver.findElement(By.name('email')).sendKeys(uniqueEmail);
    await driver.findElement(By.name('password')).sendKeys('12345');
    const submitBtn = await driver.findElement(By.css('button[type="submit"]'));
    await safeClick(submitBtn);

    await driver.wait(until.urlContains('/books'), 8000);
    console.log('TC01 OK - Usuario registrado y redirigido a /books');

   //Login
    console.log('Ejecutando TC02: Login');
    try {
      const logoutBtn = await driver.findElement(By.css('[data-test="logout"]'));
      await safeClick(logoutBtn);
      await driver.wait(until.urlContains('/login'), 5000);
    } catch (e) {
      try {
        await driver.get(`${baseUrl}/logout`);
        await driver.wait(until.urlContains('/login'), 5000);
      } catch (e2) {
      }
    }

    await driver.get(`${baseUrl}/login`);
    await driver.wait(until.elementLocated(By.css('[data-test="email"]')), 5000);
    await driver.findElement(By.css('[data-test="email"]')).sendKeys(uniqueEmail);
    await driver.findElement(By.css('[data-test="password"]')).sendKeys('12345');
    const loginBtn = await driver.findElement(By.css('[data-test="login-submit"]'));
    await safeClick(loginBtn);

    await driver.wait(until.urlContains('/books'), 8000);
    console.log('TC02 OK - Login exitoso');

    //Crear libro
    console.log('Ejecutando TC03: Crear libro');
    await driver.get(`${baseUrl}/books/new`);

    await driver.wait(until.elementLocated(By.css('[data-test="title"]')), 5000);
    await driver.findElement(By.css('[data-test="title"]')).sendKeys('El Quijote');
    await driver.findElement(By.css('[data-test="author"]')).sendKeys('Cervantes');
    await driver.findElement(By.css('[data-test="year"]')).sendKeys('1605');

    // Seleccionar género
    const genreEl = await driver.findElement(By.css('[data-test="genre"]'));
    await driver.executeScript(
      `const sel = arguments[0];
       const target = 'Ficción';
       for (let i=0; i<sel.options.length; i++) {
         if (sel.options[i].text.trim() === target) {
           sel.selectedIndex = i;
           sel.dispatchEvent(new Event('change', { bubbles: true }));
           break;
         }
       }`,
      genreEl
    );

    await driver.findElement(By.css('[data-test="note"]')).sendKeys('Clásico de la literatura');
    const saveBtn = await driver.findElement(By.css('[data-test="save"]'));
    await safeClick(saveBtn);

    await driver.wait(until.elementLocated(By.xpath(`//td[contains(text(),'El Quijote')]`)), 8000);
    console.log('TC03 OK - Libro creado');

    console.log('Todos los tests completados correctamente');

  } catch (err) {
    console.error('Error en test:', err);
  } finally {
    await driver.quit();
  }
})();
