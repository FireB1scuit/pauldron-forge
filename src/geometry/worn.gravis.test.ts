import { it } from 'vitest'
import { fuseAll } from './worn.kit'

it('every accessory fuses onto a gravis pad as one solid', () => fuseAll('gravis'), 60000)
