/** @type {import('next').NextConfig} */
const nextConfig = {
  // Document and proof-of-delivery uploads go through server actions (Vercel's request limit is 4.5 MB).
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
};
export default nextConfig;
