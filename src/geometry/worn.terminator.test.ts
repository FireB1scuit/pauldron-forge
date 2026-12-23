import { it } from 'vitest'
import { fuseAll } from './worn.kit'

it('every accessory fuses onto a terminator pad as one solid', () => fuseAll('terminator'), 60000)
