/**
 * Makes gudachari.apk in the project folder: exports the game as plain files, then packs them into the Android app.
 * Needs Android Studio, which brings the Android SDK and the right Java. Set APK_JAVA_HOME to use another JDK (17 to 24).
 */
import { execSync } from 'node:child_process';
import { copyFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const here = fileURLToPath(new URL('.', import.meta.url));
const run = (command, cwd, env = {}) => execSync(command, { cwd, stdio: 'inherit', env: { ...process.env, ...env } });

/** The Java that comes with Android Studio. The one on the PATH is often too new for Gradle. */
function studioJava() {
  const base = 'C:/Program Files/Android';
  const found = existsSync(base) ? readdirSync(base).map((d) => `${base}/${d}/jbr`) : [];
  return [...found, '/Applications/Android Studio.app/Contents/jbr/Contents/Home', '/opt/android-studio/jbr'].find((d) => existsSync(`${d}/bin/java.exe`) || existsSync(`${d}/bin/java`));
}
const java = process.env.APK_JAVA_HOME ?? studioJava() ?? process.env.JAVA_HOME;

rmSync(`${root}.next-android`, { recursive: true, force: true });
run('npx next build', root, { ANDROID_APP: '1' });
// The website offers the last APK for download. The new one must not carry it.
rmSync(`${root}.next-android/gudachari.apk`, { force: true });
// The memory for the build is given back at the end.
run(`${process.platform === 'win32' ? '.\\gradlew.bat' : './gradlew'} --no-daemon assembleRelease`, here, java ? { JAVA_HOME: java } : {});
copyFileSync(`${here}app/build/outputs/apk/release/app-release.apk`, `${root}gudachari.apk`);
// For the download button on the landing page.
copyFileSync(`${root}gudachari.apk`, `${root}public/gudachari.apk`);
console.log(`\nReady: ${root}gudachari.apk`);
