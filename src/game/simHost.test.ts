import test from 'node:test';
import assert from 'node:assert/strict';
import { SimRoomManager } from './simHost';
import { ServerMessage } from './types';

test('SimRoomManager creates 5v5 room, replaces bot on join, and restores bot on leave', () => {
  const sent: Array<{ id: string; msg: ServerMessage }> = [];
  const broadcasts: ServerMessage[] = [];
  const mgr = new SimRoomManager(
    {
      sendToClient: (id, msg) => sent.push({ id, msg }),
      broadcastRoom: (_roomId, _cids, msg) => broadcasts.push(msg),
    },
    'p2p'
  );

  const room = mgr.createRoom({
    id: 'test-room',
    code: '4821',
    name: 'Тест 5×5',
    mode: 'competitive',
    difficulty: 'normal',
    roundsToWin: 5,
  });

  let summaries = mgr.getRoomSummaries();
  assert.equal(summaries.length, 1);
  assert.equal(summaries[0].realPlayers, 0);
  assert.equal(summaries[0].botsCount, 10);
  assert.equal(summaries[0].code, '4821');
  assert.equal(summaries[0].source, 'p2p');

  const ok = mgr.joinRoom('c1', 'test-room', 'Игрок1', 'CT');
  assert.equal(ok, true);
  assert.equal(room.actors.size, 10);

  summaries = mgr.getRoomSummaries();
  assert.equal(summaries[0].realPlayers, 1);
  assert.equal(summaries[0].botsCount, 9);

  const joined = sent.find((x) => x.msg.type === 'joined_room');
  assert.ok(joined && joined.msg.type === 'joined_room');
  assert.equal(joined.msg.team, 'CT');
  assert.equal(joined.msg.snapshot.actors.length, 10);

  mgr.tickRoom(room, 0.05, true);
  assert.ok(broadcasts.some((m) => m.type === 'snapshot'));

  mgr.leaveCurrentRoom('c1');
  summaries = mgr.getRoomSummaries();
  assert.equal(summaries[0].realPlayers, 0);
  assert.equal(summaries[0].botsCount, 10);
  mgr.dispose();
});
