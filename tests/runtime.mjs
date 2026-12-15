/** Real tool-service composition shared by the cross-version tests. */
import { ToolRuntime } from '@deepseek-ai/dsh-tools'

export async function mountRuntime(ctx) {
  const runtime = new ToolRuntime(ctx)
  // 0.3 separates the root registry from the tool service. Older hosts
  // keep the registry/executor inside ToolRuntime.
  if (typeof runtime.setRoot === 'function') {
    // Older packages do not export /pipeline. Keep Vite from resolving it
    // before the runtime feature check has selected the modern branch.
    const pipelineModule = '@deepseek-ai/dsh-tools/pipeline'
    const { NativeToolRegistry } = await import(/* @vite-ignore */ pipelineModule)
    runtime.setRoot(new NativeToolRegistry())
  }
  return runtime
}

export function toolNames(runtime) {
  const definitions = typeof runtime.getAll === 'function' ? runtime.getAll() : runtime.schemas()
  return definitions.map(tool => tool.name).sort()
}
