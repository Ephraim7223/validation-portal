import { Controller } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { HubsController } from 'src/hubs/hubs.controller';

@ApiTags('Organisations')
@Controller('organisations')
export class OrganisationsController extends HubsController {}

