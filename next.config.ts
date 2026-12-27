import type { NextConfig } from 'next';

/** Set by android/build.mjs. The Android app has no server, so it is made of static files and judges the case itself. */
const app = process.env.ANDROID_APP === '1';

const config: NextConfig = {
  turbopack: { root: import.meta.dirname },
  env: { OFFLINE: app ? '1' : '' },
  // Leaves out the backend routes, which are the only .ts files here that a static export cannot hold.
  ...(app && { output: 'export', trailingSlash: true, distDir: '.next-android', pageExtensions: ['tsx'] }),
};

export default config;
