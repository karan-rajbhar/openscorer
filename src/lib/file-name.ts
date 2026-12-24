/** "Harbour Kites v Mill Owls, 20 Jul 2026.pdf": what people find again among their files, without the signs no file system takes. */
export const fileName = (words: string, ending: "pdf" | "csv" = "pdf") => `${words.replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, " ").trim()}.${ending}`;
