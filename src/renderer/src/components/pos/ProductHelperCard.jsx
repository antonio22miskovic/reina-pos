import { useState, useEffect } from 'react'
import { formatUSD } from '../../utils/currency'
import ImageZoom from '../ImageZoom'

/**
 * ProductHelperCard - Tarjeta auxiliar para mostrar información visual del producto.
 * Se muestra cuando el usuario pasa el mouse o selecciona un producto en el POS.
 * 
 * Muestra:
 * - Imagen del producto o ícono de fallback (📦)
 * - Nombre del producto
 * - Ubicación en depósito (si existe) con ícono 📍
 * - Caso de uso (si existe) con ícono 💡
 * - Precio en formato USD
 * 
 * Props:
 *   - product: Objeto con los datos del producto
 */
export default function ProductHelperCard({ product }) {
  // Estado para manejar errores de carga de imagen
  const [imageError, setImageError] = useState(false)
  // Estado para manejar el estado de carga de la imagen
  const [imageLoading, setImageLoading] = useState(true)
  // Estado para almacenar la imagen como data URL
  const [imageDataUrl, setImageDataUrl] = useState(null)
  // Estado para el zoom de imagen
  const [zoomOpen, setZoomOpen] = useState(false)
  
  // Si no hay producto, no renderizar nada
  if (!product) return null
  
  // Limpiar estados cuando cambia el producto
  useEffect(() => {
    setImageDataUrl(null)
    setImageError(false)
    setImageLoading(true)
    setZoomOpen(false)
  }, [product?.id, product?.image_path])
  
  // Obtener la imagen del producto al cambiar el image_path
  useEffect(() => {
    let mounted = true
    
    const fetchImage = async () => {
      // Si no hay image_path, no intentar cargar
      if (!product?.image_path || !product.image_path.trim()) {
        setImageLoading(false)
        return
      }
      
      try {
        if (window.api?.getProductImage) {
          const res = await window.api.getProductImage({ imagePath: product.image_path })
          if (mounted && res.success && res.data && res.data.dataUrl) {
            setImageDataUrl(res.data.dataUrl)
          }
        }
      } catch (err) {
        console.error('[ProductHelperCard] Error getting image:', err)
      } finally {
        if (mounted) setImageLoading(false)
      }
    }
    
    fetchImage()
    return () => { mounted = false }
  }, [product?.image_path])
  
  // Determinar si mostrar el fallback (📦)
  const showFallback = !imageDataUrl || imageError
  
  // Usamos flexbox para mostrar la información horizontalmente cuando está en la zona fija
  const isFixedMode = true // Always use horizontal layout for POS
  
  return (
    <div className={`flex items-center gap-4 w-full h-full ${isFixedMode ? 'flex-row' : ''}`}>
      {/* Imagen del producto o fallback 📦 */}
      <div className="flex-shrink-0">
        {showFallback ? (
          <div className="w-20 h-20 bg-slate-700 rounded-lg flex items-center justify-center text-3xl">
            📦
          </div>
        ) : (
          <img
            src={imageDataUrl}
            alt={product.name}
            className="w-20 h-20 object-cover rounded-lg cursor-pointer hover:ring-2 hover:ring-indigo-500 transition-all"
            onLoad={() => setImageLoading(false)}
            onError={() => {
              setImageError(true)
              setImageLoading(false)
            }}
            onClick={() => setZoomOpen(true)}
          />
        )}
      </div>
      
      {/* Información del producto */}
      <div className="flex-1 min-w-0">
        {/* Nombre del producto */}
        <h3 className="text-white font-semibold text-base truncate">
          {product.name}
        </h3>
        
        {/* Ubicación en depósito con ícono 📍 */}
        {product.warehouse_location && product.warehouse_location.trim() !== '' && (
          <div className="flex items-center gap-2 text-slate-400 text-xs mt-1">
            <span>📍</span>
            <span>{product.warehouse_location}</span>
          </div>
        )}
        
        {/* Caso de uso con ícono 💡 */}
        {product.use_case && product.use_case.trim() !== '' && (
          <div className="flex items-center gap-2 text-slate-400 text-xs mt-1">
            <span>💡</span>
            <span>{product.use_case}</span>
          </div>
        )}
        
        {/* Precio en formato USD */}
        <div className="mt-2">
          <span className="text-emerald-400 font-bold text-lg">
            {formatUSD(product.price_usd)}
          </span>
        </div>
      </div>

      {/* Modal de Zoom de Imagen */}
      <ImageZoom
        src={imageDataUrl}
        alt={product.name}
        isOpen={zoomOpen}
        onClose={() => setZoomOpen(false)}
        title={product.name}
      />
    </div>
  )
}