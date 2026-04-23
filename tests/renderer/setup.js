// Extiende los matchers de Vitest con los de jest-dom para tests de componentes React
import { expect } from 'vitest'
import * as matchers from '@testing-library/jest-dom/matchers'

expect.extend(matchers)
