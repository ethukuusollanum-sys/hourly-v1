import { useState, useCallback, useRef, useEffect } from 'react'
import Cropper from 'react-easy-crop'
import { useToast } from '../context/ToastContext'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../config/supabase'
import { ZoomIn, ZoomOut } from 'lucide-react'
import useDialogFocus from '../hooks/useDialogFocus'

function createImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.addEventListener('load', () => resolve(img))
    img.addEventListener('error', reject)
    img.src = url
  })
}

function getCroppedImg(imageSrc, pixelCrop, shape = 'round') {
  return new Promise((resolve, reject) => {
    createImage(imageSrc).then(image => {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')

    const size = 400
    canvas.width = size
    canvas.height = size

    if (shape === 'round') {
      ctx.beginPath()
      ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2)
      ctx.clip()
    }

    const sx = pixelCrop.x * (image.naturalWidth / image.width)
    const sy = pixelCrop.y * (image.naturalHeight / image.height)
    const sw = pixelCrop.width * (image.naturalWidth / image.width)
    const sh = pixelCrop.height * (image.naturalHeight / image.height)

    ctx.drawImage(image, Math.max(0, sx), Math.max(0, sy), Math.max(1, sw), Math.max(1, sh), 0, 0, size, size)
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Crop failed')), 'image/png')
    }).catch(reject)
  })
}

export default function CropModal({ profile, onUpdate }) {
  const { user } = useAuth()
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [file, setFile] = useState(null)
  const [imgSrc, setImgSrc] = useState('')
  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [cropShape, setCropShape] = useState('round')
  const [preview, setPreview] = useState(null)
  const modalRef = useDialogFocus(open, () => setOpen(false))

  function openModal(input) {
    const f = input.files?.[0]
    if (!f) return
    if (f.size > 10 * 1024 * 1024) { toast('Image must be under 10MB', 'er'); return }
    setFile(f)
    setCrop({ x: 0, y: 0 })
    setZoom(1)
    setCropShape('round')
    setPreview(null)
    setImgSrc('')
    const reader = new FileReader()
    reader.onload = e => setImgSrc(e.target.result)
    reader.onerror = () => { toast('Could not read that image', 'er'); setOpen(false) }
    reader.readAsDataURL(f)
    setOpen(true)
    input.value = ''
  }

  const previewUrlRef = useRef(null)
  const [cropPixels, setCropData] = useState(null)

  const onCropComplete = useCallback((croppedArea, croppedAreaPixels) => {
    setCropData(croppedAreaPixels)
  }, [])

  useEffect(() => {
    if (!open) {
      if (previewUrlRef.current) { URL.revokeObjectURL(previewUrlRef.current); previewUrlRef.current = null }
      setPreview(null)
    }
  }, [open])

  async function handleSave() {
    if (!imgSrc || !cropPixels) return
    setPreview('loading')
    try {
      const blob = await getCroppedImg(imgSrc, cropPixels, cropShape)
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = URL.createObjectURL(blob)
      setPreview(previewUrlRef.current)
    } catch {
      toast('Crop failed. Try again.', 'er')
      setPreview(null)
    }
  }

  async function handleUpload() {
    if (!preview || preview === 'loading' || !file) return
    // Capture the blob before closing (close revokes the preview URL).
    let blob
    try {
      blob = await fetch(preview).then(r => r.blob())
    } catch {
      toast('Upload failed: could not read cropped photo', 'er')
      return
    }
    if (blob.size > 2 * 1024 * 1024) {
      toast('Photo is too large (max 2 MB). Try a smaller image.', 'er')
      return
    }
    setOpen(false)
    toast('Uploading photo…', 'inf')
    try {
      // getCroppedImg always produces a PNG blob, whatever the source file.
      const filePath = `${user.id}.png`
      const { error: uploadError } = await supabase.storage
        .from('Avatar')
        .upload(filePath, blob, { upsert: true, contentType: 'image/png' })
      if (uploadError) throw uploadError

      const { data: { publicUrl } } = supabase.storage
        .from('Avatar')
        .getPublicUrl(filePath)

      const result = await onUpdate({ photo_url: publicUrl + '?cb=' + Date.now() })
      if (result?.error) throw result.error
      toast('Profile photo updated! ✓', 'ok')
    } catch (err) {
      const msg = err?.message || err?.error || 'Unknown error'
      toast('Upload failed: ' + msg, 'er')
      console.error(err)
    }
  }

  useEffect(() => {
    window.__cropModal = { open: openModal, close: () => setOpen(false) }
    return () => { delete window.__cropModal }
  })

  if (!open) return null

  return (
    <div className="ov">
      <div className="modal modal-sm" ref={modalRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={preview ? 'Preview cropped photo' : 'Crop Photo'} onClick={e => e.stopPropagation()}>
        <div className="mh">
          <h2 className="mt2">{preview ? 'Preview' : 'Crop Photo'}</h2>
        </div>

        {!preview ? (
          <div className="mb2">
            <div id="crop_area">
              <Cropper
                image={imgSrc}
                crop={crop}
                zoom={zoom}
                aspect={1}
                cropShape={cropShape}
                onCropChange={setCrop}
                onZoomChange={setZoom}
                onCropComplete={onCropComplete}
                style={{ containerStyle: { width: '100%', height: '100%', position: 'relative' } }}
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10 }}>
              <ZoomOut size={14} color="var(--tx3)" />
              <input
                type="range"
                aria-label="Zoom"
                min="1"
                max="3"
                step="0.01"
                value={zoom}
                onChange={e => setZoom(Number(e.target.value))}
                style={{ flex: 1, height: 4, accentColor: 'var(--ac)' }}
              />
              <ZoomIn size={14} color="var(--tx3)" />
            </div>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginTop: 8 }}>
              <button
                type="button"
                className={`btn ${cropShape === 'round' ? 'bp' : 'bs'} bsm`}
                aria-pressed={cropShape === 'round'}
                onClick={() => setCropShape('round')}
              >Circle</button>
              <button
                type="button"
                className={`btn ${cropShape === 'rect' ? 'bp' : 'bs'} bsm`}
                aria-pressed={cropShape === 'rect'}
                onClick={() => setCropShape('rect')}
              >Square</button>
            </div>
          </div>
        ) : (
          <div className="mb2" style={{ textAlign: 'center' }}>
            {preview === 'loading' ? (
              <div style={{ padding: 40, color: 'var(--tx3)' }}>Cropping…</div>
            ) : (
              <img src={preview} alt="preview" style={{ width: 200, height: 200, borderRadius: '50%', objectFit: 'cover', border: '2px solid var(--bd)' }} />
            )}
          </div>
        )}

        <div className="mf">
          {!preview ? (
            <>
              <button className="btn bg2 bsm" onClick={() => setOpen(false)}>Cancel</button>
              <button className="btn bp bsm" onClick={handleSave}>Crop & Preview</button>
            </>
          ) : (
            <>
              <button className="btn bg2 bsm" onClick={() => { setPreview(null); if (previewUrlRef.current) { URL.revokeObjectURL(previewUrlRef.current); previewUrlRef.current = null } }}>Back</button>
              <button className="btn bp bsm" onClick={handleUpload} disabled={preview === 'loading'}>
                {preview === 'loading' ? 'Cropping…' : 'Upload'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
