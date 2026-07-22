/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Keep the native SQLite driver out of the bundle; it's loaded via
  // createRequire at runtime in Node route handlers (with a memory fallback).
  serverExternalPackages: ['better-sqlite3'],
  webpack(config) {
    // db.ts loads the optional native driver via a computed require() so a
    // missing module degrades to the in-memory repo. Silence webpack's
    // (expected) "Critical dependency: expression" note for that one call.
    config.ignoreWarnings = [
      ...(config.ignoreWarnings ?? []),
      { module: /lib[\\/]db\.ts/, message: /Can't resolve 'better-sqlite3'|Critical dependency/ },
    ];
    return config;
  },
};

export default nextConfig;
