import { strFromU8, unzipSync } from "fflate";

export interface ReadSheet {
  name: string;
  /** Text, numbers, and null for empty cells. Dates are numbers, as in the file. */
  rows: (string | number | null)[][];
  /** Where the cells lead, by their address, such as "O7". */
  links: Record<string, string>;
  xml: string;
}

const plain = (xml: string) =>
  xml
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&#39;", "'")
    .replaceAll("&amp;", "&");
const all = (xml: string, pattern: RegExp) => [...xml.matchAll(pattern)];

/** Reads back an Excel file that we wrote, without the package that wrote it. */
export function readXlsx(bytes: Uint8Array): ReadSheet[] {
  const files = unzipSync(bytes);
  const open = (path: string) => (files[path] ? strFromU8(files[path]) : "");
  const strings = all(open("xl/sharedStrings.xml"), /<si>[^]*?<t[^>]*>([^]*?)<\/t>[^]*?<\/si>/g).map(([, text]) => plain(text));
  const targets = Object.fromEntries(
    all(open("xl/_rels/workbook.xml.rels"), /<Relationship [^>]*>/g).map(([tag]) => [/ Id="(.*?)"/.exec(tag)![1], / Target="(.*?)"/.exec(tag)![1]]),
  );
  return all(open("xl/workbook.xml"), /<sheet [^>]*>/g).map(([tag]) => {
    const file = targets[/ r:id="(.*?)"/.exec(tag)![1]].split("/").at(-1)!;
    const xml = open(`xl/worksheets/${file}`);
    const rows: ReadSheet["rows"] = [];
    for (const [, attributes, content] of all(xml, /<c ([^>]*?)(?:\/>|>([^]*?)<\/c>)/g)) {
      const [, letters, row] = /r="([A-Z]+)(\d+)"/.exec(attributes)!;
      const column = [...letters].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;
      const value = /<v>(.*?)<\/v>/.exec(content ?? "")?.[1];
      const cells = (rows[Number(row) - 1] ??= []);
      while (cells.length <= column) cells.push(null);
      if (value !== undefined) cells[column] = attributes.includes('t="s"') ? strings[Number(value)] : Number(value);
    }
    const addresses = Object.fromEntries(
      all(open(`xl/worksheets/_rels/${file}.rels`), /<Relationship [^>]*>/g).map(([one]) => [/ Id="(.*?)"/.exec(one)![1], plain(/ Target="(.*?)"/.exec(one)![1])]),
    );
    const links = Object.fromEntries(
      all(xml, /<hyperlink ref="(.*?)" r:id="(.*?)"\/>/g).map(([, cell, id]) => [cell, addresses[id]]),
    );
    return { name: plain(/ name="(.*?)"/.exec(tag)![1]), rows: Array.from(rows, (row) => row ?? []), links, xml };
  });
}
