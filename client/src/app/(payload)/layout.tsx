import { RootLayout, handleServerFunctions } from "@payloadcms/next/layouts";
import type { ServerFunctionClient } from "payload";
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

const serverFunction: ServerFunctionClient = async (args) => {
  "use server";
  return handleServerFunctions({ ...args, config, importMap });
};

export default function Layout({ children }: Args) {
  return RootLayout({
    config,
    importMap,
    serverFunction,
    children,
  });
}
