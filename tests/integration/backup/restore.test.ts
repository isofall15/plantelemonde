/**
 * La procédure de sauvegarde et de restauration (docs/BACKUP_RESTORE.md), rejouée à chaque fois :
 * les vrais scripts, une base de test jetable au même schéma, sur le Supabase local.
 */
import { execFile } from "node:child_process";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { cleanup, closePool, createActor, insertPlantation, type Actor } from "../db/helpers/db";

const run = promisify(execFile);

const CONTAINER = "supabase_db_plantelemonde";
const TARGET = `restore_essai_${process.pid}`;
// Sous Windows, « bash » seul peut désigner celui de WSL.
const BASH = process.platform === "win32" ? "C:\\Program Files\\Git\\bin\\bash.exe" : "bash";
// Les adresses sont vues de l'intérieur du conteneur, où tournent les outils PostgreSQL.
const urlOf = (database: string) => `postgresql://postgres:postgres@127.0.0.1:5432/${database}`;

let directory: string;
let owner: Actor;
let treeId: string;

const psql = async (database: string, statement: string) =>
  (await run("docker", ["exec", CONTAINER, "psql", "-U", "supabase_admin", "-d", database, "-At", "-c", statement])).stdout.trim();

function script(name: string, args: string[], env: Record<string, string>) {
  return run(BASH, [`scripts/${name}`, ...args], {
    env: {
      ...process.env,
      PG_RUN: `docker exec -i ${CONTAINER}`,
      BACKUP_PASSPHRASE: "phrase-d-essai-locale-sans-valeur",
      BACKUP_DIR: directory,
      ...env,
    },
  });
}

const restore = (file: string, env: Record<string, string> = {}) =>
  script("db-restore.sh", [file], {
    TARGET_DATABASE_URL: urlOf(TARGET),
    CONFIRM_RESTORE: "effacer-et-restaurer",
    ...env,
  });

let backupFile: string;

beforeAll(async () => {
  directory = (await mkdtemp(join(tmpdir(), "sauvegarde-"))).replaceAll("\\", "/");
  owner = await createActor();
  treeId = await insertPlantation(owner.id, { status: "approved", message: "à retrouver après restauration" });

  // La base de test : même schéma que la base locale, aucune donnée.
  await psql("postgres", `create database ${TARGET}`);
  await run("docker", [
    "exec",
    CONTAINER,
    "sh",
    "-c",
    `pg_dump -U supabase_admin --schema-only -d postgres | psql -U supabase_admin -d ${TARGET} -q -v ON_ERROR_STOP=1 -o /dev/null`,
  ]);
  // Une ligne qui n'est pas dans la sauvegarde : la restauration doit l'effacer.
  await psql(TARGET, `insert into public.continents (code, names) values ('ZZ', '{"fr":"Essai","en":"Test"}')`);

  await script("db-backup.sh", [], { DATABASE_URL: urlOf("postgres") });
  const [name] = await readdir(directory);
  backupFile = `${directory}/${name}`;
}, 90_000);

afterAll(async () => {
  await psql("postgres", `drop database if exists ${TARGET} with (force)`);
  await rm(directory, { recursive: true, force: true });
  await cleanup();
  await closePool();
});

describe("sauvegarde", () => {
  it("écrit un seul fichier, chiffré, nommé avec la version du schéma", async () => {
    expect(await readdir(directory)).toEqual([
      expect.stringMatching(/^plantelemonde-\d{8}-\d{6}-schema-\d{14}\.dump\.gpg$/),
    ]);
    const { readFile } = await import("node:fs/promises");
    const content = await readFile(backupFile);
    // Ni l'en-tête d'un fichier de pg_dump, ni une donnée lisible.
    expect(content.subarray(0, 5).toString("latin1")).not.toBe("PGDMP");
    expect(content.includes(owner.email)).toBe(false);
  });

  it("refuse une phrase trop courte, sans rien écrire", async () => {
    await expect(
      script("db-backup.sh", [], { DATABASE_URL: urlOf("postgres"), BACKUP_PASSPHRASE: "court" }),
    ).rejects.toMatchObject({ code: 1 });
    expect(await readdir(directory)).toHaveLength(1);
  });
});

describe("restauration", () => {
  it("ne fait rien sans la confirmation", async () => {
    await expect(restore(backupFile, { CONFIRM_RESTORE: "" })).rejects.toMatchObject({ code: 1 });
    expect(await psql(TARGET, "select count(*) from auth.users")).toBe("0");
  });

  it("ne fait rien avec une mauvaise phrase", async () => {
    await expect(restore(backupFile, { BACKUP_PASSPHRASE: "une-autre-phrase-assez-longue" })).rejects.toThrow();
    expect(await psql(TARGET, "select count(*) from public.continents where code = 'ZZ'")).toBe("1");
  });

  it("rend les comptes, les arbres et un compteur juste", async () => {
    await restore(backupFile);

    expect(await psql(TARGET, `select email from auth.users where id = '${owner.id}'`)).toBe(owner.email);
    expect(await psql(TARGET, `select first_name from public.profiles where id = '${owner.id}'`)).toBe("Awa");
    expect(await psql(TARGET, `select status || '|' || message from public.plantations where id = '${treeId}'`)).toBe(
      "approved|à retrouver après restauration",
    );
    // Les lignes sont revenues sans être recomptées.
    expect(
      await psql(
        TARGET,
        "select (select approved_count from public.stats_global) = (select count(*) from public.plantations where status = 'approved')",
      ),
    ).toBe("t");
    expect(await psql(TARGET, "select count(*) from public.continents where code = 'ZZ'")).toBe("0");
  }, 90_000);
});
