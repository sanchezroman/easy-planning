/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // docx, pptxgenjs and jszip are CommonJS and must stay on the Node runtime for the export route.
  experimental: {
    serverComponentsExternalPackages: ['docx', 'pptxgenjs', 'jszip'],
  },
};

export default nextConfig;
