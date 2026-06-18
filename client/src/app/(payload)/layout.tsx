import { RootLayout, handleServerFunctions } from "@payloadcms/next/layouts";
import { importMap } from "./admin/importMap";
import config from "@payload-config";
import React from "react";
import "@payloadcms/next/css";
import "@/payload/styles/admin.css";

type Args = {
  children: React.ReactNode;
};

export const metadata = {
  description: "Vandrouka Admin",
  title: "Vandrouka Admin",
};

async function serverFunction(
  ...args: Parameters<typeof handleServerFunctions>
) {
  "use server";
  return handleServerFunctions(...args);
}

export default function Layout({ children }: Args) {
  return RootLayout({
    config,
    importMap,
    serverFunction,
    children,
  });
}
