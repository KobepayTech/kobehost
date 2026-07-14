/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    // dockerode + tar-fs are server-only deps; keep them external so Next
    // doesn't try to bundle them. Add "ssh2" here when remote/SSH lands.
    serverComponentsExternalPackages: ["dockerode", "tar-fs"],
  },
};

export default nextConfig;
