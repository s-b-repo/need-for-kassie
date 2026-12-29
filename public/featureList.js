// The features of the open world, in the order they are added (features.js says what each may hook into).
// Each is made with the host world.js hands out. To add one: write its rules as a pure module with tests,
// its glue as a module that takes the host, and put it on this list.
import { createPapers } from './papers.js'
import { createTaxiWork } from './taxiwork.js'
import { createRaceday } from './raceday.js'
import { createLadderLife } from './ladderlife.js'
import { createStreetRacers } from './streetracers.js'
import { createOutrunLife } from './outrunlife.js'
import { createDragStrip } from './dragstrip.js'
import { createRaceCrowd } from './racecrowd.js'
import { createAirstream } from './airstream.js'
import { createLegacyLife } from './legacylife.js'
import { createKssLife } from './kss.js'
import { createHandyLife } from './handylife.js'
import { createPropertyLife } from './propertylife.js'
import { createFleetLife } from './taxifleetlife.js'
import { createWorkshop } from './workshop.js'
import { createMasteryLife } from './masterylife.js'
import { createTrial } from './trial.js'
import { createManhunt } from './manhunt.js'
import { createOfficers } from './officers.js'
import { createCourtLife } from './courtlife.js'
import { createGantryLife } from './gantrylife.js'
import { createPrecinctLife } from './precinctlife.js'
import { createCaseLife } from './caselife.js'
import { createPlaycall } from './playcall.js'
import { createGridLife } from './gridlife.js'
import { createClimateLife } from './climatelife.js'
import { createEmpireLife } from './empireLife.js'
import { createNetworkLife } from './networkLife.js'
import { createTradeLife } from './tradeLife.js'
import { createContractLife } from './contractLife.js'
import { createForecourt } from './forecourt.js'
import { createKeeperLife } from './keeperlife.js'
import { createSugarLife } from './sugarlife.js'
import { createStokvelLife } from './stokvellife.js'
import { createKasi } from './kasi.js'
import { createKerbServiceLife } from './kerbservicelife.js'
import { createBoomboxLife } from './boomboxlife.js'
import { createSpinShowLife } from './spinshowlife.js'
import { createStreetVoiceLife } from './streetvoicelife.js'
import { createEncountersLife } from './encounterslife.js'
import { createMpSocialLife } from './mpSocialLife.js'
import { createMpArenaLife } from './mpArenaLife.js'
import { createGoalsLife } from './goalslife.js'
import { createLessonsLife } from './lessonslife.js'

export const FEATURES = [
  ['papers', createPapers],
  ['taxi', createTaxiWork],
  ['races', createRaceday],
  ['ladder', createLadderLife],
  ['streetracers', createStreetRacers],
  ['outrun', createOutrunLife],
  ['drags', createDragStrip],
  ['racecrowd', createRaceCrowd],
  ['airstream', createAirstream],
  ['legacy', createLegacyLife],
  ['kss', createKssLife],
  ['handy', createHandyLife],
  ['workshop', createWorkshop],
  ['mastery', createMasteryLife],
  ['trial', createTrial],
  ['manhunt', createManhunt],
  ['officers', createOfficers],
  ['property', createPropertyLife], // before court: they count his hot money before he is booked
  ['court', createCourtLife], // after kss: she takes the big ones first
  ['gantry', createGantryLife],
  ['precincts', createPrecinctLife],
  ['case', createCaseLife],
  ['playcall', createPlaycall],
  ['climate', createClimateLife],
  ['grid', createGridLife],
  ['fuel', createForecourt],
  ['keepers', createKeeperLife],
  ['sugar', createSugarLife],
  ['stokvel', createStokvelLife],
  ['kasi', createKasi],
  ['fleet', createFleetLife],
  ['lessons', createLessonsLife],
  ['empire', createEmpireLife],
  ['networks', createNetworkLife],
  ['trade', createTradeLife],
  ['contracts', createContractLife],
  ['kerbservice', createKerbServiceLife],
  ['boombox', createBoomboxLife],
  ['spinshow', createSpinShowLife],
  ['streetvoice', createStreetVoiceLife],
  ['encounters', createEncountersLife],
  ['mpsocial', createMpSocialLife],
  ['mparena', createMpArenaLife],
  ['goals', createGoalsLife], // last: it counts what the others have finished
]
