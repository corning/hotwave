import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hotwave_app/src/models/agent.dart';
import 'package:hotwave_app/src/services/agent_service.dart';
import 'package:hotwave_app/src/store/agent/index.dart';
import 'package:hotwave_app/src/store/global/index.dart';

class AgentSelectSheet extends ConsumerStatefulWidget {
  final Function(Agent agent) onSelect;

  const AgentSelectSheet({super.key, required this.onSelect});

  @override
  ConsumerState<AgentSelectSheet> createState() => _AgentSelectSheetState();
}

class _AgentSelectSheetState extends ConsumerState<AgentSelectSheet> {
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _loadAgents();
  }

  Future<void> _loadAgents() async {
    setState(() => _loading = true);
    try {
      final agents = await AgentService.getAgentList();
      if (mounted && agents.isNotEmpty) {
        ref.read(agentList.notifier).loadServerAgents(agents);
      }
    } catch (_) {
      // Keep default agents on error
    }
    if (mounted) setState(() => _loading = false);
  }

  @override
  Widget build(BuildContext context) {
    final agents = ref.watch(agentList);
    final currentAgent = ref.watch(selectedAgent);
    final accent = ref.watch(brandColor);
    final tc = ref.watch(themeColors);

    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: tc.surface,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(20)),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Center(
            child: Text(
              '选择AI Agent',
              style: TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.bold,
                color: tc.textPrimary,
              ),
            ),
          ),
          const SizedBox(height: 20),
          if (_loading)
            const Center(
              child: Padding(
                padding: EdgeInsets.symmetric(vertical: 20),
                child: SizedBox(
                  width: 24,
                  height: 24,
                  child: CircularProgressIndicator(strokeWidth: 2),
                ),
              ),
            )
          else
            ...agents.map((agent) {
              final isSelected = currentAgent?.id == agent.id;
              return GestureDetector(
                onTap: () {
                  widget.onSelect(agent);
                  Navigator.of(context).pop();
                },
                child: Container(
                  margin: const EdgeInsets.only(bottom: 12),
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: isSelected
                        ? accent.withOpacity(0.08)
                        : tc.card,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(
                      color: isSelected ? accent : Colors.transparent,
                      width: 1.5,
                    ),
                  ),
                  child: Row(
                    children: [
                      Container(
                        width: 44,
                        height: 44,
                        decoration: BoxDecoration(
                          color: accent.withOpacity(0.15),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Center(
                          child: Text(
                            agent.name.substring(0, 1).toUpperCase(),
                            style: TextStyle(
                              color: accent,
                              fontWeight: FontWeight.bold,
                              fontSize: 18,
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    agent.name,
                                    style: TextStyle(
                                      fontSize: 16,
                                      fontWeight: FontWeight.w600,
                                      color: tc.textPrimary,
                                    ),
                                  ),
                                ),
                                if (agent.unreadCount > 0)
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 6, vertical: 2),
                                    margin: const EdgeInsets.only(right: 8),
                                    decoration: BoxDecoration(
                                      color: Colors.red,
                                      borderRadius: BorderRadius.circular(10),
                                    ),
                                    child: Text(
                                      agent.unreadCount > 99
                                          ? '99+'
                                          : '${agent.unreadCount}',
                                      style: const TextStyle(
                                        color: Colors.white,
                                        fontSize: 10,
                                        fontWeight: FontWeight.bold,
                                      ),
                                    ),
                                  ),
                                Container(
                                  width: 8,
                                  height: 8,
                                  decoration: BoxDecoration(
                                    shape: BoxShape.circle,
                                    color: agent.connected
                                        ? tc.success
                                        : tc.textTertiary,
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 2),
                            Text(
                              agent.description,
                              style: TextStyle(
                                fontSize: 13,
                                color: tc.textSecondary,
                              ),
                            ),
                          ],
                        ),
                      ),
                      if (isSelected)
                        Icon(
                          Icons.check_circle,
                          color: accent,
                          size: 24,
                        ),
                    ],
                  ),
                ),
              );
            }),
        ],
      ),
    );
  }
}
