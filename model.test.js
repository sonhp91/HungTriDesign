// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject, createElement, createDemoProject, createRectRoom, parseAssistantCommand, projectStats, sanitizeProject, serializeProject } from '../src/model.js';

test('creates an empty two-level project', () => {
  const p=createProject('Test');
  assert.equal(p.name,'Test');assert.equal(p.levels.length,2);assert.equal(p.elements.length,0);
});

test('creates a rectangular room with four walls', () => {
  const p=createProject();const els=createRectRoom(p,{width:6000,depth:4000});
  assert.equal(els.length,5);assert.equal(els.filter(e=>e.type==='wall').length,4);assert.equal(els.find(e=>e.type==='room').x2,5800);
});

test('demo project has architectural elements and statistics', () => {
  const p=createDemoProject(),s=projectStats(p);
  assert.ok(s.total>=10);assert.ok(s.wallLength>20000);assert.ok(s.floorArea>0);assert.equal(s.byType.door,2);
});

test('assistant parses metric room dimensions', () => {
  const p=createProject();const draft=parseAssistantCommand('Tạo phòng 6m x 4m tên Phòng khách',p);
  assert.equal(draft.elements.length,5);const room=draft.elements.find(e=>e.type==='room');assert.equal(room.name,'Phòng khách');assert.equal(room.x2-room.x1,5600);assert.equal(room.y2-room.y1,3600);
});

test('assistant creates column at supplied location', () => {
  const p=createProject();const draft=parseAssistantCommand('Tạo cột 400 mm tại 3000 2500',p);const col=draft.elements[0];
  assert.equal(col.type,'column');assert.equal(col.width,400);assert.equal(col.x1,3000);assert.equal(col.y1,2500);
});

test('serialise and validate project', () => {
  const p=createProject();p.elements.push(createElement('wall',{x1:0,y1:0,x2:5000,y2:0}));
  const loaded=sanitizeProject(JSON.parse(serializeProject(p)));assert.equal(loaded.elements.length,1);assert.equal(loaded.elements[0].type,'wall');
});

test('rejects an invalid project file', () => assert.throws(()=>sanitizeProject({foo:'bar'}),/không phải định dạng/));
