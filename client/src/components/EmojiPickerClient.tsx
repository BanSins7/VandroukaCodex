"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import type Picker from "@emoji-mart/react";

export type EmojiPickerClientProps = Omit<ComponentProps<typeof Picker>, "data">;

const EmojiPickerInner = dynamic(
  () =>
    Promise.all([import("@emoji-mart/react"), import("@emoji-mart/data")]).then(
      ([{ default: PickerComponent }, { default: data }]) =>
        function EmojiPickerWithData(props: EmojiPickerClientProps) {
          return <PickerComponent data={data} {...props} />;
        }
    ),
  { ssr: false }
);

export function EmojiPickerClient(props: EmojiPickerClientProps) {
  return <EmojiPickerInner {...props} />;
}
