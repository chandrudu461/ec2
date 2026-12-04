import { parseArgs } from "node:util";
import { readFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { generate } from "./pipeline.mjs";

try {
  const { values } = parseArgs({
    options: {
      idea: { type: "string" },
      reference: { type: "string" },
      url: { type: "string" },
      plan: { type: "string" },
      out: { type: "string" },
      provider: { type: "string" },
      model: { type: "string" },
      help: { type: "boolean" },
    },
  });
  if (values.help) {
    console.log(
      "npm run generate -- --idea 'Explain cache stampedes' [--reference notes.md | --url https://…] --out ./data/example\nOffline: npm run generate -- --plan fixtures/episode.json --out ./data/example",
    );
  } else {
    const outputDir = resolve(
      values.out || join("data", `episode-${Date.now()}`),
    );
    await mkdir(dirname(outputDir), { recursive: true });
    const workDir = await mkdtemp(join(dirname(outputDir), ".short-work-"));
    try {
      const offlinePlan =
        values.plan && JSON.parse(await readFile(values.plan, "utf8"));
      const report = await generate({
        input: { idea: values.idea, referenceUrl: values.url },
        referenceFile: values.reference && resolve(values.reference),
        offlinePlan,
        outputDir,
        workDir,
        providerOptions: { provider: values.provider, model: values.model },
        onStage: async (stage) => console.error(stage),
      });
      console.log(JSON.stringify({ outputDir, ...report }, null, 2));
    } finally {
      await rm(workDir, { recursive: true, force: true });
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
