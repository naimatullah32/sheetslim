<p align="center"><img src="docs/logo.svg" alt="sheetslim logo" width="88"></p>
<h1 align="center">sheetslim</h1>
<p align="center">
  <a href="https://naimatullah32.github.io/sheetslim/"><img src="https://img.shields.io/badge/Use_it_in_your_browser-17693f?style=for-the-badge" alt="Use it in your browser"></a>
  <a href="#use-the-command"><img src="https://img.shields.io/badge/Command-1a1a1a?style=for-the-badge" alt="Command"></a>
  <a href="#how-do-i-know-my-data-is-safe"><img src="https://img.shields.io/badge/Is_my_data_safe%3F-1a1a1a?style=for-the-badge" alt="Is my data safe?"></a>
</p>
<p align="center">
  <strong>Why is my Excel file so big?</strong><br>
  Finds the reason, and removes formatting on empty cells without touching your data.
</p>
<p align="center">
  <a href="https://github.com/naimatullah32/sheetslim/actions/workflows/test.yml"><img src="https://github.com/naimatullah32/sheetslim/actions/workflows/test.yml/badge.svg" alt="test status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT license"></a>
</p>

---

Your list has 500 rows, but the file has 20 MB and takes forever to open. Press <kbd>Ctrl</kbd> + <kbd>End</kbd>: if Excel jumps to row 150,000, the file is full of empty cells that each store a font or a number format.

```text
2.6 MB is now 45 KB, 98% smaller

Empty cells that take space
  Orders: your data ends at row 501
    1,039,493 empty cells and 148,499 empty rows far away from it can go
```

## Use it in your browser

Open **[naimatullah32.github.io/sheetslim](https://naimatullah32.github.io/sheetslim/)** and choose your file. Nothing is installed or uploaded: the page has no server, and your file stays on your computer.

<p align="center"><img src="assets/page.png" width="620" alt="The page after a file went from 2.6 MB to 45 KB"></p>

## Use the command

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
npx github:naimatullah32/sheetslim report.xlsx            # saves report.slim.xlsx
npx github:naimatullah32/sheetslim report.xlsx --check    # only explains
```

| Option | What it does |
| --- | --- |
| `--check` | Explains what takes the space and saves nothing. Exit code `1` when the file can be smaller |
| `--trim` | Also removes colours, borders and row heights far away from your data |
| `--output FILE` | Another name for the result |
| `--json` | Prints the result as JSON |

From JavaScript: `import { slim } from 'sheetslim'`, then `slim(bytes)` returns a report and the new file as `output`.

## What it removes, and what it doesn't

| | Normal | With `--trim` |
| --- | --- | --- |
| Empty cells whose formatting can't be seen, such as a font or number format | Removed | Removed |
| Empty cells with a colour or border | Kept, and counted | Removed |
| Anything within 1,000 rows below your data or 50 columns beside it | Kept | Kept |
| Values, formulas, charts, pictures, tables, pivot tables, macros | Kept | Kept |
| Hidden rows, and cells you may fill in on a protected sheet | Kept | Kept |

If pictures, pivot tables or links to other files make your file big, sheetslim tells you what to do in Excel, but doesn't change them.

## How do I know my data is safe?

- Your original file is never changed. You get a copy.
- Before saving, sheetslim reads the new file again and compares every cell that has content. If anything differs, nothing is saved.
- A sheet that is built in an unusual way is left alone.

We ran it on 368 Excel files from the test collection of [Apache POI](https://github.com/apache/poi). It never crashed. Damaged files, files with a password and old `.xls` files were refused. Five files became smaller, for example:

| File | Before | After |
| --- | --- | --- |
| CVLKRA-KYC_Download_File_Structure_V3.1.xlsx | 204 KB | 66 KB |
| 51585.xlsx | 262 KB | 78 KB |

Two other programs checked these results. openpyxl found the same values, formulas and formats in all files it could read (it can't open one of the originals either). LibreOffice drew the same pages; for the longest file we compared the first 25 of 63.

**We have not tested the results in Microsoft Excel itself.** Open your copy and look at it before you delete the original.

## Limits

- If your file is big because it has a lot of data, this won't help.
- Formats you prepared more than 1,000 rows below your data are gone. New rows there start without them.
- Macros that depend on the last used cell can find a different one.
- "Too many different cell formats": sheetslim counts the formats and warns you, but doesn't merge them. Excel for Windows can, with Inquire > Clean Excess Cell Formatting.
- `.xls` and `.xlsb` files must be saved as `.xlsx` first.
- Very big files can be too much for a browser. Use the command.

## Similar tools

- [leancell](https://github.com/LeonardoPizzoquero/leancell) makes files smaller in another way, by storing the same cells more compactly.
- [ExcelFileCleaner](https://github.com/davecra/ExcelFileCleaner) is a Windows program that also cleans up styles.

## Contributing

If something looks different after sheetslim, that is the worst bug it can have. Please [open an issue](https://github.com/naimatullah32/sheetslim/issues), without private data. To work on it: `npm install`, `npm test`, and `npm run build` after changing `src`.

MIT © [Niamat Ullah](https://github.com/naimatullah32)
