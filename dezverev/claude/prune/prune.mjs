#!/usr/bin/env node
// Idempotent prune script for the Babylon.js doc-fork.
// Reads manifest.txt, matches against tracked files via `git ls-files`,
// runs `git rm -rf` on matches. See README.md for context.

import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "..", "..", "..");
const MANIFEST = resolve(__dirname, "manifest.txt");

const dryRun = process.argv.includes("--dry-run");
const verbose = process.argv.includes("--verbose") || dryRun;

function git(args, opts = {}) {
    return execFileSync("git", args, {
        cwd: REPO_ROOT,
        encoding: "utf8",
        maxBuffer: 256 * 1024 * 1024,
        ...opts,
    });
}

function readManifest(path) {
    return readFileSync(path, "utf8")
        .split(/\r?\n/)
        .map((l) => l.replace(/#.*$/, "").trim())
        .filter(Boolean);
}

function patternToRegex(pat) {
    let r = "";
    let i = 0;
    while (i < pat.length) {
        const c = pat[i];
        if (c === "*" && pat[i + 1] === "*") {
            r += ".*";
            i += 2;
            if (pat[i] === "/") i++;
        } else if (c === "*") {
            r += "[^/]*";
            i++;
        } else if (".+?^$(){}|[]\\".includes(c)) {
            r += "\\" + c;
            i++;
        } else {
            r += c;
            i++;
        }
    }
    return new RegExp("^" + r + "$");
}

function matchEntry(entry, files) {
    if (entry.includes("*")) {
        const re = patternToRegex(entry);
        return files.filter((f) => re.test(f));
    }
    return files.filter((f) => f === entry || f.startsWith(entry + "/"));
}

function batchRm(files) {
    const BATCH = 200;
    for (let i = 0; i < files.length; i += BATCH) {
        const chunk = files.slice(i, i + BATCH);
        git(["rm", "-rf", "--", ...chunk]);
    }
}

function main() {
    const entries = readManifest(MANIFEST);
    if (entries.length === 0) {
        console.log("Manifest is empty. Nothing to do.");
        return;
    }

    const tracked = git(["ls-files", "-z"]).split("\0").filter(Boolean);
    const toDelete = new Set();
    let matched = 0;
    let missed = 0;

    for (const entry of entries) {
        const hits = matchEntry(entry, tracked);
        if (hits.length === 0) {
            console.log(`notice: no matches for "${entry}"`);
            missed++;
        } else {
            hits.forEach((h) => toDelete.add(h));
            matched++;
            if (verbose) console.log(`  ${entry}  -> ${hits.length} file(s)`);
        }
    }

    if (toDelete.size === 0) {
        console.log(`\nNothing to remove. (${matched} matched, ${missed} missed)`);
        return;
    }

    if (dryRun) {
        console.log(
            `\n--dry-run: ${toDelete.size} tracked files would be removed ` +
                `(${matched} patterns matched, ${missed} missed).`
        );
        const sorted = [...toDelete].sort();
        const preview = sorted.slice(0, 50);
        for (const f of preview) console.log(`  ${f}`);
        if (sorted.length > preview.length) {
            console.log(`  ... and ${sorted.length - preview.length} more`);
        }
        return;
    }

    batchRm([...toDelete]);
    console.log(
        `\nRemoved ${toDelete.size} tracked files ` +
            `(${matched} patterns matched, ${missed} missed).`
    );
}

main();
