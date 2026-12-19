import { AdapterConfigError } from "./errors.js";

export interface ContainerTestRunnerConfig {
  imageName: string;
  testCommand: string;
  worktreePath: string;
  memoryLimit: string;
  pidsLimit: number;
  cpus: string;
  tmpfsSizeMb: number;
  containerName?: string;
}

export const DEFAULT_CONTAINER_IMAGE = "vegapunk-target-runner:latest";
export const DEFAULT_CONTAINER_TEST_COMMAND = "npm test";

const SENSITIVE_ENV_KEY_PATTERN =
  /(TOKEN|SECRET|KEY|PASSWORD|CREDENTIAL|AUTH|PAT)/i;

/**
 * Builds hardened `docker run` arguments for running target repository tests
 * with zero outbound network access (`--network=none`) and no host secrets.
 */
export function buildNoNetworkContainerRunArgs(
  config: Partial<ContainerTestRunnerConfig> & { worktreePath: string }
): string[] {
  const worktreePath = config.worktreePath.trim();
  if (!worktreePath) {
    throw new AdapterConfigError(
      "worktreePath is required to build container test-runner arguments."
    );
  }
  const imageName = (config.imageName ?? DEFAULT_CONTAINER_IMAGE).trim();
  const testCommand = (
    config.testCommand ?? DEFAULT_CONTAINER_TEST_COMMAND
  ).trim();
  if (!imageName || !testCommand) {
    throw new AdapterConfigError(
      "imageName and testCommand must be non-empty for container test execution."
    );
  }

  const memoryLimit = config.memoryLimit ?? "2g";
  const pidsLimit = config.pidsLimit ?? 256;
  const cpus = config.cpus ?? "2";
  const tmpfsSizeMb = config.tmpfsSizeMb ?? 512;

  const args = ["run", "--rm"];
  if (config.containerName?.trim()) {
    args.push("--name", config.containerName.trim());
  }
  args.push(
    "--network=none",
    "--read-only",
    `--tmpfs=/tmp:rw,exec,nosuid,nodev,size=${tmpfsSizeMb}m`,
    "--cap-drop=ALL",
    "--security-opt=no-new-privileges:true",
    `--memory=${memoryLimit}`,
    `--pids-limit=${pidsLimit}`,
    `--cpus=${cpus}`,
    "-v",
    `${worktreePath}:/workspace:ro`,
    "-e",
    "HOME=/tmp",
    "-e",
    "npm_config_cache=/tmp/.npm",
    "-e",
    `VEGAPUNK_TEST_CMD=${testCommand}`,
    imageName
  );
  return args;
}

/** Filters an env object so zero secrets can ever be passed into a test container. */
export function assertNoSecretsInContainerEnv(
  env: Readonly<Record<string, string | undefined>>
): void {
  for (const key of Object.keys(env)) {
    if (SENSITIVE_ENV_KEY_PATTERN.test(key)) {
      throw new AdapterConfigError(
        `Refusing to forward sensitive environment variable '${key}' into test container.`
      );
    }
  }
}
