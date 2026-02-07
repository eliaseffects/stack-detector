/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "cdn.simpleicons.org"
      },
      {
        protocol: "https",
        hostname: "www.google.com"
      }
    ]
  }
};

export default nextConfig;
