import { it } from 'vitest'
import { fuseAll } from './worn.kit'

it('every accessory fuses onto a tacticus pad as one solid', () => fuseAll('tacticus'), 60000)
