import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const deployPagesSha = "368f82528645a54fb793d4d04e342629a3f51346";
const uploadPagesSha = "fc324d3547104276b827a68afc52ff2a11cc49c9";

const workflows: Array<{ file: string; uploadJob: string }> = [
  { file: "publish.yml", uploadJob: "publish" },
  { file: "accept-public.yml", uploadJob: "accept" },
  { file: "pages.yml", uploadJob: "build" },
];

function readWorkflow(name: string): string {
  return readFileSync(join(root, ".github/workflows", name), "utf8");
}

function permissionsBlock(yaml: string): string {
  const match = yaml.match(/^permissions:\n((?:[ \t].*\n?)*)/m);
  return match?.[1] ?? "";
}

function jobBlock(yaml: string, jobName: string): string {
  const jobsIndex = yaml.indexOf("\njobs:\n");
  if (jobsIndex < 0) throw new Error("missing jobs section");
  const body = yaml.slice(jobsIndex + "\njobs:\n".length);
  const jobs = new Map<string, string>();
  for (const part of body.split(/\n(?=  [A-Za-z0-9_-]+:\n)/)) {
    const name = part.match(/^  ([A-Za-z0-9_-]+):/)?.[1];
    if (name) jobs.set(name, part);
  }
  const block = jobs.get(jobName);
  if (!block) throw new Error(`missing job ${jobName}`);
  return block;
}

describe("pages deploy retry", () => {
  for (const { file, uploadJob } of workflows) {
    describe(file, () => {
      const yaml = readWorkflow(file);
      const upload = jobBlock(yaml, uploadJob);
      const deploy = jobBlock(yaml, "deploy");

      it("uploads once in the build job and deploys in a later job", () => {
        expect(yaml.match(/upload-pages-artifact@/g) ?? []).toHaveLength(1);
        expect(yaml.match(/deploy-pages@/g) ?? []).toHaveLength(1);
        const attemptAt = upload.indexOf("GITHUB_RUN_ATTEMPT");
        const uploadAt = upload.indexOf("upload-pages-artifact@");
        expect(attemptAt).toBeGreaterThan(-1);
        expect(uploadAt).toBeGreaterThan(attemptAt);
        expect(upload).toContain(uploadPagesSha);
        expect(upload).not.toContain("deploy-pages@");
        expect(deploy).toContain(deployPagesSha);
        expect(deploy).not.toContain("upload-pages-artifact@");
        expect(deploy).toContain(`needs: ${uploadJob}`);
        const waitAt = deploy.indexOf("sleep 15");
        const deployAt = deploy.indexOf("deploy-pages@");
        expect(waitAt).toBeGreaterThan(-1);
        expect(deployAt).toBeGreaterThan(waitAt);
      });

      it("retries deploy with the recorded artifact name and does not upload that name again", () => {
        expect(upload).toContain(
          'echo "name=github-pages-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}" >> "$GITHUB_OUTPUT"',
        );
        expect(upload).toContain("pages_artifact: ${{ steps.pages-artifact.outputs.name }}");
        expect(upload).toContain("name: ${{ steps.pages-artifact.outputs.name }}");
        expect(deploy).toContain(
          `artifact_name: \${{ needs.${uploadJob}.outputs.pages_artifact }}`,
        );
        expect(deploy).not.toContain("github.run_attempt");
        expect(deploy).not.toContain("GITHUB_RUN_ATTEMPT");
        expect(deploy).not.toContain("npm run collect");
        expect(deploy).not.toContain("npm run build");
        expect(deploy).not.toContain("npm ci");
        expect(deploy).not.toContain("accept-verified");
        expect(deploy).not.toContain("git commit");
        expect(deploy).not.toContain("git push");
        expect(deploy).toContain('if [ -z "$PAGES_ARTIFACT" ]');
      });

      it("keeps the shared pages concurrency group from cancelling an upload", () => {
        expect(yaml).toContain("group: pages");
        expect(yaml).toContain("cancel-in-progress: false");
        expect(yaml).not.toContain("cancel-in-progress: true");
      });

      it("does not grant actions write or continue after a failed step", () => {
        const permissions = permissionsBlock(yaml);
        expect(permissions).toContain("pages: write");
        expect(permissions).toContain("id-token: write");
        expect(permissions).not.toContain("actions:");
        expect(yaml).not.toContain("continue-on-error");
        expect(yaml).not.toContain("actions: write");
      });
    });
  }

  it("leaves publish and accept able to push collected data, and pages read-only for contents", () => {
    expect(permissionsBlock(readWorkflow("publish.yml"))).toContain("contents: write");
    expect(permissionsBlock(readWorkflow("accept-public.yml"))).toContain("contents: write");
    const pages = permissionsBlock(readWorkflow("pages.yml"));
    expect(pages).toContain("contents: read");
    expect(pages).not.toContain("contents: write");
  });
});
