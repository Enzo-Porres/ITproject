# Conectar TÉCNICO IT con Firebase

Se hace una sola vez y lleva unos 10 minutos. El plan gratuito (Spark) no pide tarjeta.
Los nombres de los menús pueden variar un poco según el idioma de la consola.

## 1. Crear el proyecto

1. Entrá a <https://console.firebase.google.com> con tu cuenta de Google.
2. Tocá **Crear un proyecto** y ponele `tecnico-it`.
3. Google Analytics no hace falta: desactivalo.

## 2. Crear la base de datos

1. En el menú, entrá a **Firestore Database** y tocá **Crear base de datos**.
2. Ubicación: `southamerica-east1` (São Paulo). Después no se puede cambiar.
3. Elegí **modo de producción**.

## 3. Crear la cuenta del dueño

1. Entrá a **Authentication** y tocá **Comenzar**.
2. En **Método de acceso**, habilitá **Correo electrónico/contraseña**. La opción del vínculo por correo no hace falta.
3. En **Usuarios**, tocá **Agregar usuario** y escribí el correo del dueño y una contraseña segura.
4. Copiá el **UID** que aparece en la fila del usuario.

## 4. Pegar las reglas de seguridad

1. Volvé a **Firestore Database** y abrí la pestaña **Reglas**.
2. Borrá lo que haya y pegá todo el contenido de `firestore.rules`.
3. Reemplazá `PEGAR_ACA_EL_UID` por el UID del paso 3, dejando las comillas.
4. Tocá **Publicar**.

## 5. Copiar la configuración web

1. Entrá a **Configuración del proyecto** (el engranaje) y, en **Tus apps**, tocá el ícono **</>**.
2. Ponele `web` de nombre. No actives Firebase Hosting.
3. Copiá el bloque `firebaseConfig`.
4. En `datos.js`, reemplazá `const firebase = null;` por esos datos:

```js
const firebase = {
  apiKey: '…',
  authDomain: '….firebaseapp.com',
  projectId: '…',
  appId: '…'
};
```

Estos datos se pueden publicar: solo identifican el proyecto. Lo que protege la información son las reglas del paso 4.
La contraseña del dueño, en cambio, no va en ningún archivo ni se comparte por chat.

## Uso diario

- Página de los clientes: <https://enzo-porres.github.io/ITproject/>
- App del dueño: <https://enzo-porres.github.io/ITproject/admin/>
- Para instalarla en el iPhone: abrirla en Safari y tocar **Compartir → Agregar a inicio**.
- Para verla con datos de ejemplo, sin tocar nada real: agregar `?demo` al final del link.
