// Puente con Android cuando la app corre como APK. En el navegador queda en null.
export let native = null;
export async function initNative() { if (window.Capacitor?.isNativePlatform?.()) { try { native = (await import('./native-android.js')).default; await native.init?.(); } catch (e) { console.error(e); } } return native; }
