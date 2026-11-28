
import { Events, PermissionsBitField } from 'discord.js';
import { logger } from '../utils/logger.js';

export default {
  name: Events.GuildRoleCreate,
  once: false,

  async execute(role) {
    try {
      if (role.name !== 'Whitelisted') return;

      logger.info(
        `[WHITELISTED] New Whitelisted role detected: ${role.id}`
      );

      if (role.managed) {
        logger.error('[WHITELISTED] Cannot edit managed role.');
        return;
      }

      const botMember = await role.guild.members.fetchMe();

      if (!botMember.permissions.has(PermissionsBitField.Flags.ManageRoles)) {
        logger.error('[WHITELISTED] Missing Manage Roles permission.');
        return;
      }

      if (!role.editable) {
        logger.error('[WHITELISTED] Role is above the bot in the role hierarchy.');
        return;
      }

      await role.setPermissions(
        new PermissionsBitField(0n),
        'Automatically removing all permissions from new Whitelisted role'
      );

      logger.info(
        `[WHITELISTED] Successfully removed all permissions from role ${role.id}`
      );

    } catch (error) {
      logger.error('[WHITELISTED] Failed to remove permissions:', error);
    }
  },
};
