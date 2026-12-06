import { runPipeline, type PipelineInput } from './index.ts'

self.onmessage = (e: MessageEvent<PipelineInput>) => {
  try {
    const result = runPipeline(e.data)
    self.postMessage({ result }, { transfer: [result.region.buffer, result.regionColor.buffer, result.labels.buffer, ...(result.lines ? [result.lines.buffer] : [])] })
  } catch (err) {
    self.postMessage({ error: String(err) })
  }
}
