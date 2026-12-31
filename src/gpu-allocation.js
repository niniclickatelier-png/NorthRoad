// WebKit can throw synchronously when the shared GPU process exits.
// In that case device.lost can arrive after the failing scene is disposed.
// A RangeError or OperationError by itself can also be a media failure.
export function allocationFailure(error){
  return error?.name==='GPUOutOfMemoryError'||
    /^GPUDevice\.create(Buffer|Texture): Unable to create \1\b/i.test(error?.message)
}
