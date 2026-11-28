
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

const WHITELISTED_ROLE_ID = "1576272555705114796";
const TARGET_USER_ID = "1274657066350542962";

export default {
  name: Events.ClientReady,
  once: true,

  async execute(client) {
    try {
      client.user.setPresence(config.bot.presence);

      startupLog(`Ready! Logged in as ${client.user.tag}`);
      startupLog(`Serving ${client.guilds.cache.size} guild(s)`);
      startupLog(`Loaded ${client.commands.size} commands`);

      // COMPLETE BOT PERMISSION REPORT
      for (const guild of client.guilds.cache.values()) {
        try {
          const botMember = await guild.members.fetchMe();

          startupLog("========================================");
          startupLog(`[BOT PERMISSIONS] Server: ${guild.name}`);
          startupLog(`[BOT PERMISSIONS] Bot: ${botMember.user.tag}`);
          startupLog(`[BOT PERMISSIONS] User ID: ${botMember.id}`);
          startupLog(`[BOT PERMISSIONS] Highest role: ${botMember.roles.highest.name}`);
          startupLog(`[BOT PERMISSIONS] Role position: ${botMember.roles.highest.position}`);
          startupLog(`[BOT PERMISSIONS] Administrator: ${botMember.permissions.has(PermissionsBitField.Flags.Administrator)}`);
          startupLog("-------- ALL SERVER PERMISSIONS --------");

          const enabledPermissions = botMember.permissions.toArray();

          for (const [name, permission] of Object.entries(PermissionsBitField.Flags)) {
            const enabled = botMember.permissions.has(permission);

            startupLog(
              `[BOT PERMISSIONS] ${name}: ${enabled ? "YES" : "NO"}`
            );
          }

          startupLog("----------------------------------------");
          startupLog(`[BOT PERMISSIONS] Total enabled permissions: ${enabledPermissions.length}`);
          startupLog("========================================");
        } catch (error) {
          logger.error(`[BOT PERMISSIONS] Failed to inspect ${guild.name}:`, error);
        }
      }

      // REMOVE ALL PERMISSIONS FROM NEWEST WHITELISTED ROLE
      for (const guild of client.guilds.cache.values()) {
        try {
          const roles = await guild.roles.fetch();

          const whitelistedRoles = roles
            .filter(role => role.name === "Whitelisted")
            .sort((a, b) => b.createdTimestamp - a.createdTimestamp);

          const role = whitelistedRoles.first();

          if (!role) {
            startupLog(`[WHITELISTED] No Whitelisted role found in ${guild.name}`);
            continue;
          }

          startupLog(`[WHITELISTED] Role ID: ${role.id}`);
          startupLog(`[WHITELISTED] Role position: ${role.position}`);
          startupLog(`[WHITELISTED] Role editable: ${role.editable}`);
          startupLog(`[WHITELISTED] Current permissions: ${role.permissions.toArray().join(", ") || "NONE"}`);

          const botMember = await guild.members.fetchMe();

          if (
            !botMember.permissions.has(PermissionsBitField.Flags.ManageRoles) &&
            !botMember.permissions.has(PermissionsBitField.Flags.Administrator)
          ) {
            logger.error("[WHITELISTED] Bot cannot edit roles: missing permissions.");
            continue;
          }

          if (!role.editable) {
            logger.error("[WHITELISTED] Cannot edit role: check role hierarchy.");
            continue;
          }

          if (role.permissions.bitfield !== 0n) {
            await role.setPermissions(
              0n,
              "Removing all permissions from the newest Whitelisted role"
            );
          }

          startupLog(`[WHITELISTED] Permissions confirmed: ${role.permissions.toArray().join(", ") || "NONE"}`);

          // GIVE THE SAME WHITELISTED ROLE TO THE SPECIFIC USER
          const member = await guild.members.fetch(TARGET_USER_ID);

          if (member.roles.cache.has(role.id)) {
            startupLog(`[WHITELISTED] ${member.user.tag} already has the role.`);
          } else {
            if (!role.editable) {
              logger.error("[WHITELISTED] Cannot assign role: check role hierarchy.");
              continue;
            }

            await member.roles.add(
              role,
              "Automatically assigning Whitelisted role"
            );

            startupLog(
              `[WHITELISTED] SUCCESS: Assigned role ${role.id} to ${member.user.tag}`
            );
          }
        } catch (error) {
          logger.error(`[WHITELISTED] Failed in ${guild.name}:`, error);
        }
      }

      if (client.config?.features?.music) {
        initRiffyAfterReady(client);
      }

      const reconciliationSummary =
        await reconcileReactionRoleMessages(client);

      startupLog(
        `Reaction role reconciliation: scanned ${reconciliationSummary.scannedMessages}, removed ${reconciliationSummary.removedMessages}, errors ${reconciliationSummary.errors}`
      );

      const ticketPanelSummary =
        await reconcileTicketPanels(client);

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

      const levelRoleSummary =
        await reconcileLevelRoles(client);

      startupLog(
        `Level role sync: scanned ${levelRoleSummary.scannedGuilds} guilds, pruned ${levelRoleSummary.prunedRewardEntries} stale rewards, re-awarded ${levelRoleSummary.rolesReAwarded} roles, errors ${levelRoleSummary.errors}`
      );

    } catch (error) {
      logger.error("Error in ready event:", error);
    }
  },
};
