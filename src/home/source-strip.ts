import { SOURCE_REGISTRY, type SourceRecord } from "../data/sources/registry";

export interface HomeSourceChip {
  id: string;
  name: string;
  state: string;
  live: boolean;
}

/** Collecting sources first, preserving registry order inside each group. */
export function homeSourceChips(sources: readonly SourceRecord[] = SOURCE_REGISTRY): HomeSourceChip[] {
  return sources
    .map((source) => ({
      id: source.id,
      name: stripName(source),
      state: stripState(source),
      live: collecting(source),
    }))
    .sort((left, right) => Number(right.live) - Number(left.live));
}

function collecting(source: SourceRecord): boolean {
  return source.channel === "native-public" && source.scheduled && source.enabled;
}

function stripName(source: SourceRecord): string {
  if (source.id === "github-pytorch-atom") return "PyTorch Atom";
  return source.name;
}

function stripState(source: SourceRecord): string {
  if (collecting(source)) return "定时采集";
  if (source.channel === "private-bridge") return "未接入";
  return "不采集";
}
