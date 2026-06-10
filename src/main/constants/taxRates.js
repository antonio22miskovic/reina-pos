export const TAX_TYPES = {
  G: { name: 'General', percent: 16 },
  R: { name: 'Reducida', percent: 8 },
  E: { name: 'Exento', percent: 0 },
  A: { name: 'Adicional', percent: 31 }
}

export const IVA_RATES = {
  'G': 0.16,
  'R': 0.08,
  'A': 0.31,
  'E': 0.00
}

export const IGTF_RATE = 0.03

export const IGTF_APPLICABLE_METHODS = ['CASH_USD', 'CRYPTO']

export const TAX_CODE_MAP = {
  'G': 'i01',
  'R': 'i02',
  'E': 'i00',
  'A': 'i03'
}

export const VALID_PAYMENT_METHODS = ['CASH_USD', 'CASH_BS', 'PAGO_MOVIL', 'ZELLE', 'CARD', 'CASHEA', 'CRYPTO']
