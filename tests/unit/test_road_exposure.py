from backend.app.road_exposure import select_roads

def test_crossing():
    def road(id, coords):
        return {"geometry":{"type":"LineString","coordinates":coords},"properties":{"edge_id":id}}
    roads = [road("cross", [[79.08,21.14],[79.10,21.14]]),
             road("outside", [[79.08,21.15],[79.10,21.15]])]
    assert [r["edge_id"] for r in select_roads(roads,79.09,21.14,100)] == ["cross"]
