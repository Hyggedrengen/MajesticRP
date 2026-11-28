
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

const WHITELISTED_ROLE_NAME = "Whitelisted";
const whitelistedRoleIds = new Map();

async function setupWhitelistedRole(client) {
  for (const guild of client.guilds.cache.values()) {
    try {
      const botMember = await guild.members.fetchMe();

      if (!botMember.permissions.has(PermissionsBitField.Flags.ManageRoles)) {
        logger.warn(`Missing Manage Roles permission in ${guild.name}`);
        continue;
      }

      const roles = await guild.roles.fetch();

      // Find an existing Whitelisted role that the bot can manage.
      let role = roles
        .filter(
          (r) =>
            r.name.toLowerCase() === WHITELISTED_ROLE_NAME.toLowerCase() &&
            !r.managed &&
            r.position < botMember.roles.highest.position
        )
        .sort((a, b) => b.position - a.position)
        .first();

      // Create the role only if no manageable one exists.
      if (!role) {
        role = await guild.roles.create({
          name: WHITELISTED_ROLE_NAME,
          color: 0xFFFFFF,
          permissions: [
            PermissionsBitField.Flags.Administrator,
          ],
          reason: "Automatic Whitelisted administrator role setup",
        });

        startupLog(`Created Whitelisted role in ${guild.name}`);
      }

      // Ensure correct color and permissions.
      await role.setColor(0xFFFFFF, "Whitelisted role configuration");

      await role.setPermissions(
        PermissionsBitField.Flags.Administrator,
        "Whitelisted administrator permissions"
      );

      whitelistedRoleIds.set(guild.id, role.id);

      startupLog(`Whitelisted role configured in ${guild.name}`);

      // Fetch all current members.
      const members = await guild.members.fetch();

      let assigned = 0;
      let failed = 0;

      for (const member of members.values()) {
        if (member.roles.cache.has(role.id)) continue;

        try {
          await member.roles.add(
            role,
            "Automatically assigning Whitelisted role"
          );

          assigned++;
        } catch (error) {
          failed++;
          logger.warn(
            `Could not assign Whitelisted to ${member.user.tag}: ${error.message}`
          );
        }
      }

      startupLog(
        `Whitelisted assignments in ${guild.name}: ${assigned} assigned, ${failed} failed`
      );
    } catch (error) {
      logger.error(
        `Whitelisted setup failed in ${guild.name}:`,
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

      // Create/configure the role and assign it to existing members.
      await setupWhitelistedRole(client);

      // Automatically assign the role to future members.
      client.on(Events.GuildMemberAdd, async (member) => {
        try {
          let roleId = whitelistedRoleIds.get(member.guild.id);

          if (!roleId) {
            const roles = await member.guild.roles.fetch();

            const role = roles.find(
              (r) =>
                r.name.toLowerCase() ===
                  WHITELISTED_ROLE_NAME.toLowerCase() &&
                !r.managed
            );

            if (!role) return;

            roleId = role.id;
            whitelistedRoleIds.set(member.guild.id, roleId);
          }

          await member.roles.add(
            roleId,
            "Automatically assigning Whitelisted to new member"
          );
        } catch (error) {
          logger.error(
            `Failed to assign Whitelisted to new member: ${error.message}`
          );
        }
      });

      if (client.config?.features?.music) {
        initRiffyAfterReady(client);
      }

      const reconciliationSummary =
        await reconcileReactionRoleMessages(client);

      startupLog(
        `Reaction role reconciliation: scanned ${reconciliationSummary.scannedMessages}, removed ${reconciliationSummary.removedMessages}, errors ${reconciliationSummary.errors}`
      );

      const ticketPanelSummary = await reconcileTicketPanels(client);

      startupLog(
        `Ticket panel health: scanned ${ticketPanelSummary.scannedGuilds} guilds, healthy ${ticketPanelSummary.healthyPanels}, deleted ${ticketPanelSummary.deletedPanels}, missing channel ${ticketPanelSummary.missingChannels}, recovered ${ticketPanelSummary.recoveredIds}, errors ${ticketPanelSummary.errors}`
      );

      const verificationPanelSummary =
        await reconcileVerificationPanels(client);

      startupLog(
        `Verification panel health: scanned ${verificationPanelSummary.scannedGuilds} guilds, healthy ${verificationPanelSummary.healthyPanels}, deleted ${verificationPanelSummary.deletedPanels}, missing channel ${verificationPanelSummary.missingChannels}, recovered ${verificationPanelSummary.recoveredIds}, errors ${verificationPanelSummary.errors}`
      );

      const reactionRolePanelSummary =
        await reconcileReactionRolePanelHealth(client);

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
