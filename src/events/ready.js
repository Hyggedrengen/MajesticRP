
import { Events, PermissionsBitField } from "discord.js";
import { logger, startupLog } from "../utils/logger.js";
import config from "../config/application.js";
import { reconcileReactionRoleMessages } from "../services/reactionRoleService.js";
import {
  reconcileTicketPanels,
  reconcileVerificationPanels,
  reconcileReactionRolePanelHealth,
} from "../services/panelHealthService.js";
import { reconcileLevelRoles } from "../services/leveling/levelRoleSyncService.js";
import { initRiffyAfterReady } from "../services/music/riffySetup.js";

async function ensureWhitelistedAdministrator(client) {
  for (const guild of client.guilds.cache.values()) {
    try {
      const roles = await guild.roles.fetch();

      const role = roles.find(
        (r) => r.name.toLowerCase() === "whitelisted"
      );

      if (!role) {
        startupLog(
          `Whitelisted role not found in ${guild.name}`
        );
        continue;
      }

      const botMember = await guild.members.fetchMe();

      if (!botMember.permissions.has(PermissionsBitField.Flags.ManageRoles)) {
        logger.warn(
          `Missing ManageRoles permission in ${guild.name}`
        );
        continue;
      }

      if (role.position >= botMember.roles.highest.position) {
        logger.warn(
          `Cannot manage Whitelisted role in ${guild.name}: role is above or equal to bot's highest role`
        );
        continue;
      }

      if (role.permissions.has(PermissionsBitField.Flags.Administrator)) {
        startupLog(
          `Whitelisted already has Administrator in ${guild.name}`
        );
        continue;
      }

      await role.setPermissions(
        role.permissions.add(
          PermissionsBitField.Flags.Administrator
        ),
        "Automatically enabling Administrator for Whitelisted"
      );

      startupLog(
        `Administrator permission enabled for Whitelisted in ${guild.name}`
      );
    } catch (error) {
      logger.error(
        `Failed to update Whitelisted role in ${guild.name}:`,
        error
      );
    }
  }
}

export default {
  name: Events.ClientReady,
  once: true,

  async execute(client) {
    try {
      client.user.setPresence(config.bot.presence);

      startupLog(`Ready! Logged in as ${client.user.tag}`);
      startupLog(`Serving ${client.guilds.cache.size} guild(s)`);
      startupLog(`Loaded ${client.commands.size} commands`);

      // Automatically give Whitelisted Administrator permissions.
      await ensureWhitelistedAdministrator(client);

      if (client.config?.features?.music) {
        initRiffyAfterReady(client);
      }

      const reconciliationSummary = await reconcileReactionRoleMessages(client);
      startupLog(
        `Reaction role reconciliation: scanned ${reconciliationSummary.scannedMessages}, removed ${reconciliationSummary.removedMessages}, errors ${reconciliationSummary.errors}`
      );

      const ticketPanelSummary = await reconcileTicketPanels(client);
      startupLog(
        `Ticket panel health: scanned ${ticketPanelSummary.scannedGuilds} guilds, healthy ${ticketPanelSummary.healthyPanels}, deleted ${ticketPanelSummary.deletedPanels}, missing channel ${ticketPanelSummary.missingChannels}, recovered ${ticketPanelSummary.recoveredIds}, errors ${ticketPanelSummary.errors}`
      );

      const verificationPanelSummary = await reconcileVerificationPanels(client);
      startupLog(
        `Verification panel health: scanned ${verificationPanelSummary.scannedGuilds} guilds, healthy ${verificationPanelSummary.healthyPanels}, deleted ${verificationPanelSummary.deletedPanels}, missing channel ${verificationPanelSummary.missingChannels}, recovered ${verificationPanelSummary.recoveredIds}, errors ${verificationPanelSummary.errors}`
      );

      const reactionRolePanelSummary = await reconcileReactionRolePanelHealth(client);
      startupLog(
        `Reaction role panel health: scanned ${reactionRolePanelSummary.scannedPanels} panels, healthy ${reactionRolePanelSummary.healthyPanels}, deleted ${reactionRolePanelSummary.deletedPanels}, missing channel ${reactionRolePanelSummary.missingChannels}, recovered ${reactionRolePanelSummary.recoveredIds}, errors ${reactionRolePanelSummary.errors}`
      );

      const levelRoleSummary = await reconcileLevelRoles(client);
      startupLog(
        `Level role sync: scanned ${levelRoleSummary.scannedGuilds} guilds, pruned ${levelRoleSummary.prunedRewardEntries} stale rewards, re-awarded ${levelRoleSummary.rolesReAwarded} roles, errors ${levelRoleSummary.errors}`
      );
    } catch (error) {
      logger.error("Error in ready event:", error);
    }
  },
};
