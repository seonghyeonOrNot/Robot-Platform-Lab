import { EventBus } from '@/events/bus'
import { createIdbConfigRepository } from '@/repositories/config-repository'
import { createIdbFragmentRepository, createIdbOrgRepository } from '@/repositories/admin-repository'
import { createIdbDataRepository } from '@/repositories/data-repository'
import { createIdbAssetRepository } from '@/repositories/asset-repository'
import { AssetService } from '@/application/services/asset-service'
import { createIdbFleetRepository } from '@/repositories/fleet-repository'
import { createIdbRuntimeRepository } from '@/repositories/runtime-repository'
import { ConfigService } from './services/config-service'
import { ControlService } from './services/control-service'
import { FleetService } from './services/fleet-service'
import { FragmentService } from './services/fragment-service'
import { OrgService } from './services/org-service'
import { LogService } from './services/log-service'
import { DataService } from './services/data-service'
import { RegistryService } from './services/registry-service'
import { TrainingService } from './services/training-service'
import { MotionService } from './services/motion-service'
import { CapabilityService } from './services/capability-service'
import { ObservationService } from './services/observation-service'
import { RuntimeManager } from './services/runtime-manager'

/** 조립부(composition root): 구현체(IndexedDB, MockRuntime)를 고르는 유일한 곳. */
export const eventBus = new EventBus()
const fleetRepo = createIdbFleetRepository()
const configRepo = createIdbConfigRepository()
const runtimeRepo = createIdbRuntimeRepository()

export const fleetService = new FleetService(fleetRepo, eventBus)
export const configService = new ConfigService(configRepo, eventBus)
export const logService = new LogService(runtimeRepo, eventBus)
export const observationService = new ObservationService(runtimeRepo, eventBus)
export const runtimeManager = new RuntimeManager(fleetRepo, configService, logService, observationService, eventBus)
export const controlService = new ControlService(fleetRepo, runtimeManager, logService, eventBus)
export const capabilityService = new CapabilityService(fleetRepo, configService, runtimeManager, logService, eventBus)
export const motionService = new MotionService(fleetRepo, configService, logService, eventBus)
const dataRepo = createIdbDataRepository()
export const dataService = new DataService(dataRepo, observationService, eventBus)
export const trainingService = new TrainingService(dataRepo, dataService, eventBus)
export const registryService = new RegistryService(dataRepo, configService, fleetRepo)
export const fragmentService = new FragmentService(createIdbFragmentRepository(), configService, fleetRepo, eventBus)
configService.setFragmentSource(fragmentService)
export const orgService = new OrgService(createIdbOrgRepository(), eventBus)
export const assetService = new AssetService(createIdbAssetRepository(), eventBus)
