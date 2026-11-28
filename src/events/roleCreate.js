
import { Events } from 'discord.js';
import { logger } from '../utils/logger.js';

export default {
  name: Events.GuildRoleCreate,
  once: false,

  async execute(role) {
    if (role.name !== 'Whitelisted') return;

    try {
      logger.info(`[AUTO DELETE] Found Whitelisted role: ${role.id}`);

      await role.delete('Automatically deleting Whitelisted role');

      logger.info(`[AUTO DELETE] Successfully deleted Whitelisted role: ${role.id}`);
    } catch (error) {
      logger.error(`[AUTO DELETE] Could not delete Whitelisted role:`, error);
    }
  },
};
