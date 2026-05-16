/**
 * ImageZoom - Componente reutilizable para zoom de imágenes.
 * Muestra un modal para visualizar imágenes en tamaño completo.
 * 
 * Props:
 *   - src: URL de la imagen (data URL o ruta)
 *   - alt: Texto alternativo para la imagen
 *   - isOpen: boolean - Controla si el modal está abierto
 *   - onClose: Función - Callback al cerrar el modal
 *   - title: string (opcional) - Título a mostrar sobre la imagen
 */
export default function ImageZoom({ src, alt, isOpen, onClose, title }) {
  if (!isOpen || !src) return null

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/95 p-4"
      onClick={onClose}
    >
      <button
        className="absolute top-4 right-4 text-slate-400 hover:text-white text-2xl leading-none transition-colors"
        onClick={onClose}
        aria-label="Cerrar zoom"
      >
        ✕
      </button>
      
      <div className="flex flex-col items-center max-w-[90vw] max-h-[90vh]" onClick={(e) => e.stopPropagation()}>
        {title && (
          <p className="text-slate-300 text-sm mb-4 font-medium text-center">
            {title}
          </p>
        )}
        <img
          src={src}
          alt={alt || 'Imagen ampliada'}
          className="max-w-full max-h-[80vh] object-contain rounded-lg shadow-2xl"
        />
        <p className="text-slate-600 text-xs mt-4">
          Click fuera o ✕ para cerrar
        </p>
      </div>
    </div>
  )
}