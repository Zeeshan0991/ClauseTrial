"use client";

import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Highlight from "@tiptap/extension-highlight";
import { useEffect } from "react";

type Props = {
  text: string;
  onTextSelected: (selectedText: string) => void;
};

export default function DocumentViewer({ text, onTextSelected }: Props) {
  const editor = useEditor({
    extensions: [StarterKit, Highlight],
    content: `<p>${text.replace(/\n/g, "</p><p>")}</p>`,
    editable: false, // reviewer can select text, but never edit the source document itself
    onSelectionUpdate: ({ editor }) => {
      const { from, to } = editor.state.selection;
      const selected = editor.state.doc.textBetween(from, to, " ");
      if (selected.trim().length > 0) {
        onTextSelected(selected.trim());
      }
    },
  });

  // Re-render editor content if the underlying text prop changes (e.g. switching documents)
  useEffect(() => {
    if (editor && text) {
      editor.commands.setContent(`<p>${text.replace(/\n/g, "</p><p>")}</p>`);
    }
  }, [text, editor]);

  return (
    <div style={{ border: "1px solid #ccc", padding: "1rem", maxHeight: 400, overflowY: "auto" }}>
      <EditorContent editor={editor} />
    </div>
  );
}