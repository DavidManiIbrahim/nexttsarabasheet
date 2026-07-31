# NextTsarabaSheet

Building an app like Excel is a massive undertaking, so the best way to approach this with an AI is to start with a Minimum Viable Product (MVP) and iterate from there.

Here is a highly structured, comprehensive prompt you can use to instruct an AI (including myself) to generate the foundational code for a spreadsheet application.

### The Prompt

**Copy and paste the text below:**

> **Role:** You are an expert frontend software engineer who specializes in building complex, interactive web applications.

> **Task:** I want you to build the Minimum Viable Product (MVP) of a web-based spreadsheet application, similar to Microsoft Excel or Google Sheets.

> **Tech Stack:** Please use React, TypeScript, and Tailwind CSS. (If you need to use specific libraries for state management or math parsing, please explain why).

> **Core Requirements:**

>  1. **Grid UI:** Render a spreadsheet grid with column headers (A, B, C... Z) and row numbers (1 to 100). The headers should remain sticky when scrolling.

>  2. **Cell Selection & Editing:** Users must be able to click on a cell to select it and double-click (or type directly) to edit its contents.

>  3. **Formula Bar:** Include a formula bar at the top of the grid that displays the raw value (or formula) of the currently selected cell and allows editing.

>  4. **Basic Evaluation:**

>    * If a cell contains plain text or numbers, render it as is.

>    * If a cell starts with an equals sign (=), evaluate it as a formula (e.g., =10+20 should display 30).

>  5. **Cell Referencing (Crucial):** Formulas must be able to reference other cells (e.g., =A1+B1).

>  6. **Reactivity:** When a cell's value changes, any other cells that reference it must automatically recalculate and update their displayed values.

> **Architecture & State Management:**

>  * Implement a robust state management approach to keep track of the raw cell values, the computed/evaluated values, and the active/selected cell.

>  * Avoid infinite loops in circular dependencies (e.g., A1 =B1 and B1 =A1). Just return an #ERR or string if a circular dependency is detected.

> **Output format:**

> Please provide the complete, modular code required to run this app. Break down the components logically (e.g., Spreadsheet, Grid, Cell, FormulaBar, and utils/parser).

> 

### Why this prompt works:

 * **Scopes the problem:** It limits the grid size and sticks to basic math/references so the AI doesn't get overwhelmed trying to build pivot tables on the first try.

 * **Defines the architecture:** It explicitly asks for separation of raw values vs. evaluated values, which is the secret sauce of how spreadsheets work.

 * **Handles edge cases:** It preemptively addresses circular dependencies, which is the most common bug when building a spreadsheet parser.

What technology stack were you planning to use to build this (e.g., React, Vue, Python, Vanilla JS), and are there any specific Excel features you definitely want to include in your version?

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/294028ed-2918-4b53-94f2-f843fecc28a2).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
