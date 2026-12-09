import type { MetadataRoute } from "next";

// Name, colours and icons used when someone adds AprilSe to their phone's home screen.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "AprilSe · pay and tax coach",
    short_name: "AprilSe",
    description: "Your payslip explained, your tax checked, and one step that saves you money.",
    start_url: "/",
    display: "standalone",
    background_color: "#070708",
    theme_color: "#070708",
    icons: [
      { src: "/icons/192", sizes: "192x192", type: "image/png" },
      { src: "/icons/512", sizes: "512x512", type: "image/png" },
      { src: "/aprilse-icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
}
