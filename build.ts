const projectRoot = new URL(".", import.meta.url);
Deno.chdir(projectRoot);

try {
  await Deno.remove("dist", { recursive: true });
} catch (error) {
  if (!(error instanceof Deno.errors.NotFound)) throw error;
}

const process = new Deno.Command(Deno.execPath(), {
  args: [
    "bundle",
    "--platform=browser",
    "--minify",
    "--outdir=dist",
    "src/index.html",
  ],
  stdout: "inherit",
  stderr: "inherit",
}).spawn();

const status = await process.status;
if (!status.success) Deno.exit(status.code);
