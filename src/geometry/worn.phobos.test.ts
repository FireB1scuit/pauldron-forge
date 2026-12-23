import { it } from 'vitest'
import { fuseAll } from './worn.kit'

it('every accessory fuses onto a phobos pad as one solid', () => fuseAll('phobos'), 60000)
